// Source: RESEARCH.md Pattern 19 — D-15/D-16 email template factories.
// Localized to French for Reelo (fork of the English D-15 default).
// Plain HTML (per D-16) — no MJML / React Email; per-project may swap.
//
// Phase 5's email-queue cron consumes outbox `email.*` events and calls these
// factories to produce the EmailJob row. Phase 1 just defines the factories
// and emits the outbox events.
//
// WR-03 — Defense-in-depth: ALL interpolated values in HTML strings MUST
// flow through `htmlEscape()`. The verification code is currently constrained
// to `[A-Z2-9]{8}` upstream (VERIFICATION_CODE_REGEX), so XSS is impossible
// today. But the function signature accepts `string` and future templates
// (e.g. password-changed notifications including the user's display name)
// will reuse this pattern — escape at the source so a careless add can't
// inject HTML. Plain-text body has no HTML interpretation, so no escape
// needed there.
//
// O1 audit fix — `expiresAt` is now threaded from the outbox payload so the
// rendered TTL matches `AUTH_VERIFICATION_TTL_MIN` (was hardcoded "15 minutes"
// which lied when operators tuned the env var).
import 'server-only';

export interface EmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export interface VerificationEmailArgs {
  code: string;
  email: string;
  /** Optional ISO-8601 expiry; falls back to "soon" wording when omitted. */
  expiresAt?: string;
}

export interface ResetPasswordEmailArgs {
  code: string;
  email: string;
  /** Optional ISO-8601 expiry; falls back to "soon" wording when omitted. */
  expiresAt?: string;
}

/**
 * Minimal HTML escape for template interpolation. Covers the OWASP-recommended
 * five-character set (`& < > " '`). Apply to EVERY user-controlled (or
 * potentially user-controlled) value before interpolating into an HTML
 * template string.
 */
function htmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Render the TTL window as "dans N minutes" / "dans N heures" — rounds to the
 * unit the user would actually read. Falls back to a vague "bientôt" when no
 * timestamp is provided or the parse fails (defensive: a malformed payload
 * should never break email rendering).
 *
 * Bias rounding toward the FLOOR so we never overstate the TTL: telling a
 * user "dans 15 minutes" when 14m59s remain (and the code is about to expire)
 * leads to a frustrating retry loop. Floor it to "dans 14 minutes" — they may
 * be earlier than promised, never later.
 */
function ttlWording(expiresAtIso: string | undefined): string {
  if (!expiresAtIso) return 'bientôt';
  const expiresMs = Date.parse(expiresAtIso);
  if (Number.isNaN(expiresMs)) return 'bientôt';
  const remainingMs = expiresMs - Date.now();
  if (remainingMs <= 0) return 'bientôt'; // expired by the time we render; pre-cron drift
  const minutes = Math.floor(remainingMs / 60_000);
  if (minutes < 1) return 'dans moins d’une minute';
  if (minutes < 60) return `dans ${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.floor(minutes / 60);
  return `dans ${hours} heure${hours === 1 ? '' : 's'}`;
}

// Reelo-branded, email-client-safe layout (tables + inline styles only).
function layout(opts: {
  preheader: string;
  title: string;
  intro: string;
  code: string;
  ttl: string;
}): string {
  const { preheader, title, intro, code, ttl } = opts;
  return `<!doctype html><html lang="fr"><body style="margin:0;padding:0;background:#FFF8F1;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFF8F1;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#1A1714;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
<tr><td style="padding:0 4px 20px;font-size:28px;font-weight:800;letter-spacing:-1px;">reel<span style="color:#FF5A1F;">o</span></td></tr>
<tr><td style="background:#FFFFFF;border-radius:24px;padding:32px 28px;">
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;font-weight:800;">${title}</h1>
<p style="margin:0 0 24px;font-size:16px;line-height:1.5;color:#4A443D;">${intro}</p>
<div style="background:#FFF4EA;border-radius:16px;padding:20px;text-align:center;font-family:'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#1A1714;">${code}</div>
<p style="margin:20px 0 0;font-size:14px;line-height:1.5;color:#6B645C;">Ce code expire ${ttl}. Si tu n’as rien demandé, ignore simplement cet e-mail.</p>
</td></tr>
<tr><td style="padding:20px 4px 0;font-size:12px;line-height:1.5;color:#8A8178;">Reelo · Tu écris. Ton double parle.<br>Abidjan · Dakar</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

export function verificationEmail(args: VerificationEmailArgs): EmailTemplate {
  const code = htmlEscape(args.code);
  const ttl = ttlWording(args.expiresAt);
  return {
    subject: `Ton code Reelo : ${args.code}`,
    html: layout({
      preheader: `Ton code de vérification : ${code}`,
      title: 'Bienvenue sur Reelo !',
      intro: 'Voici ton code pour confirmer ton adresse e-mail. Tape-le dans l’application.',
      code,
      ttl,
    }),
    text: `Bienvenue sur Reelo !\n\nTon code de vérification : ${args.code}\n\nCe code expire ${ttl}. Si tu n’as rien demandé, ignore simplement cet e-mail.\n\nReelo · Tu écris. Ton double parle.`,
  };
}

export function resetPasswordEmail(args: ResetPasswordEmailArgs): EmailTemplate {
  const code = htmlEscape(args.code);
  const ttl = ttlWording(args.expiresAt);
  return {
    subject: `Ton code pour changer de mot de passe : ${args.code}`,
    html: layout({
      preheader: `Code pour changer ton mot de passe : ${code}`,
      title: 'Nouveau mot de passe',
      intro: 'Tu as demandé à changer ton mot de passe Reelo. Voici ton code :',
      code,
      ttl,
    }),
    text: `Tu as demandé à changer ton mot de passe Reelo.\n\nTon code : ${args.code}\n\nCe code expire ${ttl}. Si tu n’as rien demandé, ignore simplement cet e-mail : ton mot de passe ne change pas.\n\nReelo · Tu écris. Ton double parle.`,
  };
}
