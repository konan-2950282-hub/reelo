'use client';

// Inscription / code e-mail / connexion / mot de passe oublié — the Landing's
// modal (1.2–1.4 in the design). Bottom sheet on mobile, centered on desktop.
// Wired to the starter's /api/auth/* routes.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, storeCsrfToken } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

export type AuthMode = 'signup' | 'login';
type View = AuthMode | 'code' | 'forgot' | 'reset' | 'reset-done';

const CODE_LEN = 8;
const RESEND_DELAY_S = 60;

export function frMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Impossible de joindre le serveur. Vérifie ta connexion.';
  switch (err.code) {
    case 'INVALID_CREDENTIALS':
    case 'INVALID_CURRENT_PASSWORD':
      return 'E-mail ou mot de passe incorrect.';
    case 'ACCOUNT_SUSPENDED':
      return 'Ce compte est suspendu. Contacte-nous sur WhatsApp.';
    case 'PASSWORD_TOO_SHORT':
      return 'Le mot de passe doit faire au moins 8 caractères.';
    case 'PASSWORD_BANNED':
      return 'Ce mot de passe est trop courant. Choisis-en un autre.';
    case 'PASSWORD_PWNED':
      return 'Ce mot de passe a déjà fuité sur internet. Choisis-en un autre.';
    case 'VERIFICATION_CODE_INVALID':
      return 'Code incorrect. Vérifie-le et réessaie.';
    case 'VERIFICATION_CODE_EXPIRED':
      return 'Ce code a expiré. Demande un nouveau code.';
    case 'VALIDATION_FAILED':
      return 'Vérifie les informations saisies.';
    case 'LOCKED_OUT':
    case 'TOO_MANY_LOGIN_ATTEMPTS':
    case 'TOO_MANY_SIGNUP_ATTEMPTS':
    case 'TOO_MANY_VERIFY_ATTEMPTS':
    case 'TOO_MANY_RESET_REQUESTS':
    case 'TOO_MANY_RESET_ATTEMPTS':
      return 'Trop de tentatives. Réessaie dans quelques minutes.';
    default:
      return err.status === 429
        ? 'Trop de tentatives. Réessaie dans quelques minutes.'
        : 'Une erreur est survenue. Réessaie.';
  }
}

const inputCls =
  'h-[54px] w-full rounded-[14px] border-[1.5px] border-line-2 bg-white px-4 text-base outline-none focus:border-2 focus:border-brand';
const primaryBtn =
  'flex h-[58px] w-full items-center justify-center rounded-full bg-brand text-lg font-bold text-white disabled:opacity-45';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-bold">{label}</span>
      {children}
    </label>
  );
}

function ErrorBox({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return (
    <div
      role="alert"
      className="bg-fail-soft text-fail-ink rounded-xl px-3.5 py-3 text-sm font-semibold"
    >
      {msg}
    </div>
  );
}

function PasswordInput({
  value,
  onChange,
  placeholder,
  autoComplete,
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete: string;
  invalid?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        required
        minLength={8}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputCls} pr-24 ${invalid ? 'border-fail border-2' : ''}`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="text-ink absolute top-1/2 right-4 -translate-y-1/2 text-[13px] font-bold"
      >
        {show ? 'Masquer' : 'Afficher'}
      </button>
    </div>
  );
}

function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="relative" onClick={() => ref.current?.focus()}>
      <div className="grid grid-cols-8 gap-1.5" aria-hidden>
        {Array.from({ length: CODE_LEN }, (_, i) => (
          <div
            key={i}
            className={`bg-cream flex h-[52px] items-center justify-center rounded-[10px] font-mono text-xl font-medium ${
              i === Math.min(value.length, CODE_LEN - 1)
                ? 'border-brand border-2'
                : 'border-line-2 border-[1.5px]'
            }`}
          >
            {value[i] ?? ''}
          </div>
        ))}
      </div>
      <input
        ref={ref}
        aria-label="Code reçu par e-mail"
        inputMode="text"
        autoCapitalize="characters"
        autoComplete="one-time-code"
        maxLength={CODE_LEN}
        value={value}
        onChange={(e) =>
          onChange(
            e.target.value
              .toUpperCase()
              .replace(/[^0-9A-Z]/g, '')
              .slice(0, CODE_LEN),
          )
        }
        className="absolute inset-0 h-full w-full opacity-0"
      />
    </div>
  );
}

export function AuthSheet({
  open,
  initialMode,
  onClose,
  onSignedIn,
}: {
  open: boolean;
  initialMode: AuthMode;
  onClose: () => void;
  /** Stay on the page once signed in (free trial) instead of navigating away. */
  onSignedIn?: () => void;
}) {
  const router = useRouter();
  const { refresh } = useAuth();
  const [view, setView] = useState<View>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  // Where to land once the code is validated: a new account goes to create
  // its double, a returning (unverified) login goes to the dashboard.
  const [afterVerify, setAfterVerify] = useState<'/double' | '/app'>('/double');

  useEffect(() => {
    if (open) {
      setView(initialMode);
      setError(null);
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  if (!open) return null;

  function go(v: View) {
    setError(null);
    setCode('');
    setView(v);
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(frMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const onSignup = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api('/api/auth/signup', { method: 'POST', body: { email, password } });
      setAfterVerify('/double');
      setResendIn(RESEND_DELAY_S);
      go('code');
    });
  };

  const onLogin = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      try {
        const res = await api<{ csrfToken?: string }>('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        if (res.csrfToken) storeCsrfToken(res.csrfToken);
        await refresh();
        onClose();
        if (onSignedIn) onSignedIn();
        else router.push('/app');
      } catch (err) {
        if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
          await api('/api/auth/resend-verification', { method: 'POST', body: { email } }).catch(
            () => {},
          );
          setAfterVerify('/app');
          setResendIn(RESEND_DELAY_S);
          go('code');
          return;
        }
        throw err;
      }
    });
  };

  const onVerify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await api<{ csrfToken?: string }>('/api/auth/verify-email', {
        method: 'POST',
        body: { email, code },
      });
      if (res.csrfToken) storeCsrfToken(res.csrfToken);
      await refresh();
      onClose();
      if (onSignedIn) onSignedIn();
      else router.push(afterVerify);
    });
  };

  const onResend = () =>
    void run(async () => {
      await api('/api/auth/resend-verification', { method: 'POST', body: { email } });
      setResendIn(RESEND_DELAY_S);
    });

  const onForgot = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api('/api/auth/forgot-password', { method: 'POST', body: { email } });
      setPassword('');
      go('reset');
    });
  };

  const onReset = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api('/api/auth/reset-password', {
        method: 'POST',
        body: { email, code, newPassword: password },
      });
      setPassword('');
      go('reset-done');
    });
  };

  const tabs = (
    <div className="bg-sand grid grid-cols-2 rounded-full p-1" role="tablist">
      {(['signup', 'login'] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="tab"
          aria-selected={view === m}
          onClick={() => go(m)}
          className={`flex h-[42px] items-center justify-center rounded-full ${
            view === m
              ? 'bg-white font-bold shadow-[0_2px_6px_rgba(26,23,20,.08)]'
              : 'text-muted font-semibold'
          }`}
        >
          {m === 'signup' ? 'Inscription' : 'Connexion'}
        </button>
      ))}
    </div>
  );

  const title = (t: string) => (
    <h2 className="font-display text-[28px] font-extrabold tracking-[-0.02em]">{t}</h2>
  );
  const back = (to: View) => (
    <button
      type="button"
      onClick={() => go(to)}
      className="text-muted self-start text-[15px] font-bold"
    >
      ← Retour
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center lg:items-center"
      role="dialog"
      aria-modal="true"
    >
      <div className="absolute inset-0 bg-[rgba(26,23,20,.55)]" onClick={onClose} />
      <div className="relative flex max-h-[92dvh] w-full flex-col gap-[18px] overflow-y-auto rounded-t-[32px] bg-white px-5 pt-3 pb-9 lg:max-w-[440px] lg:rounded-[32px] lg:px-8 lg:pt-8">
        <div className="bg-line-2 h-[5px] w-11 self-center rounded-full lg:hidden" />

        {view === 'signup' && (
          <form onSubmit={onSignup} className="flex flex-col gap-[18px]">
            {tabs}
            {title('Crée ton compte')}
            <ErrorBox msg={error} />
            <Field label="E-mail">
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Mot de passe">
              <PasswordInput
                value={password}
                onChange={setPassword}
                placeholder="8 caractères minimum"
                autoComplete="new-password"
              />
            </Field>
            <button type="submit" disabled={busy} className={primaryBtn}>
              {busy ? 'Un instant…' : 'Créer mon compte'}
            </button>
            <p className="text-muted text-center text-xs leading-[1.4]">
              En continuant, tu acceptes les Conditions et la Politique de confidentialité.
            </p>
          </form>
        )}

        {view === 'login' && (
          <form onSubmit={onLogin} className="flex flex-col gap-[18px]">
            {tabs}
            {title('Content de te revoir')}
            <ErrorBox msg={error} />
            <Field label="E-mail">
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Mot de passe">
              <PasswordInput
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
                invalid={!!error}
              />
            </Field>
            <button
              type="button"
              onClick={() => go('forgot')}
              className="text-brand-dark self-end text-sm font-bold"
            >
              Mot de passe oublié ?
            </button>
            <button type="submit" disabled={busy} className={primaryBtn}>
              {busy ? 'Un instant…' : 'Me connecter'}
            </button>
          </form>
        )}

        {view === 'code' && (
          <form onSubmit={onVerify} className="flex flex-col gap-[18px]">
            {back('signup')}
            {title('Vérifie ta boîte mail')}
            <p className="text-ink-soft text-[15px] leading-[1.45]">
              On a envoyé un code de 8 caractères à <b className="text-ink">{email}</b>.
            </p>
            <ErrorBox msg={error} />
            <CodeInput value={code} onChange={setCode} />
            <p className="text-muted text-sm">
              Pas reçu ?{' '}
              {resendIn > 0 ? (
                <>
                  <b className="text-ink">Renvoyer le code</b> dans 0:
                  {String(resendIn).padStart(2, '0')}
                </>
              ) : (
                <button type="button" onClick={onResend} className="text-ink font-bold underline">
                  Renvoyer le code
                </button>
              )}
            </p>
            <button
              type="submit"
              disabled={busy || code.length !== CODE_LEN}
              className={primaryBtn}
            >
              {busy ? 'Vérification…' : 'Valider'}
            </button>
          </form>
        )}

        {view === 'forgot' && (
          <form onSubmit={onForgot} className="flex flex-col gap-[18px]">
            {back('login')}
            {title('Mot de passe oublié')}
            <p className="text-ink-soft text-[15px] leading-[1.45]">
              Entre ton e-mail : on t’envoie un code pour choisir un nouveau mot de passe.
            </p>
            <ErrorBox msg={error} />
            <Field label="E-mail">
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </Field>
            <button type="submit" disabled={busy} className={primaryBtn}>
              {busy ? 'Envoi…' : 'Recevoir un code'}
            </button>
          </form>
        )}

        {view === 'reset' && (
          <form onSubmit={onReset} className="flex flex-col gap-[18px]">
            {back('forgot')}
            {title('Nouveau mot de passe')}
            <p className="text-ink-soft text-[15px] leading-[1.45]">
              Si un compte existe pour <b className="text-ink">{email}</b>, tu as reçu un code de 8
              caractères.
            </p>
            <ErrorBox msg={error} />
            <CodeInput value={code} onChange={setCode} />
            <Field label="Nouveau mot de passe">
              <PasswordInput
                value={password}
                onChange={setPassword}
                placeholder="8 caractères minimum"
                autoComplete="new-password"
              />
            </Field>
            <button
              type="submit"
              disabled={busy || code.length !== CODE_LEN}
              className={primaryBtn}
            >
              {busy ? 'Un instant…' : 'Changer mon mot de passe'}
            </button>
          </form>
        )}

        {view === 'reset-done' && (
          <div className="flex flex-col gap-[18px]">
            {title('C’est fait !')}
            <p className="text-ink-soft text-[15px] leading-[1.45]">
              Ton mot de passe est changé. Connecte-toi avec le nouveau.
            </p>
            <button type="button" onClick={() => go('login')} className={primaryBtn}>
              Me connecter
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
