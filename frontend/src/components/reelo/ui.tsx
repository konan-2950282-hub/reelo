'use client';

// Small shared building blocks used across the Reelo pages.
import { useEffect } from 'react';
import { cn } from '@/lib/utils';

export const btnPrimary =
  'flex h-[58px] w-full items-center justify-center rounded-full bg-brand text-lg font-bold text-white disabled:opacity-45';
export const btnOutline =
  'flex h-[52px] w-full items-center justify-center rounded-full text-base font-bold shadow-[inset_0_0_0_2px_#1A1714]';
export const btnGhost = 'flex h-11 w-full items-center justify-center text-[15px] font-bold';
export const h1Flow = 'font-display text-[30px] leading-[1.05] font-extrabold tracking-[-0.02em]';

/** Pill segmented control (Inscription/Connexion, J'écris/L'IA/Mon audio, account tabs). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn('bg-sand grid rounded-full p-1 text-[13px]', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex h-10 items-center justify-center rounded-full px-1 ${
            value === o.value
              ? 'bg-white font-extrabold shadow-[0_2px_6px_rgba(26,23,20,.08)]'
              : 'text-muted font-semibold'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Mobile-first column used by full-screen flows; centered card on desktop. */
export function FlowFrame({
  children,
  dark = false,
}: {
  children: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <div className={cn('min-h-dvh lg:py-10', dark ? 'bg-ink lg:bg-[#2A2622]' : 'bg-cream')}>
      <div
        className={cn(
          'mx-auto flex min-h-dvh w-full max-w-[480px] flex-col pt-3 lg:min-h-[844px] lg:overflow-hidden lg:rounded-[40px] lg:shadow-[0_30px_60px_-30px_rgba(26,23,20,.3)]',
          dark ? 'bg-ink text-cream-2' : 'bg-cream',
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** Sticky footer holding the flow's primary action. */
export function FlowFooter({
  children,
  bordered = false,
}: {
  children: React.ReactNode;
  bordered?: boolean;
}) {
  return (
    <div
      className={cn(
        'sticky bottom-0 flex flex-none flex-col gap-2 px-5 pt-4 pb-[34px]',
        bordered ? 'border-line border-t bg-white' : 'bg-inherit',
      )}
    >
      {children}
    </div>
  );
}

/** Bottom sheet (mobile) / centered dialog (desktop). */
export function Sheet({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center lg:items-center"
      role="dialog"
      aria-modal="true"
    >
      <div className="absolute inset-0 bg-[rgba(26,23,20,.55)]" onClick={onClose} />
      <div className="relative flex max-h-[92dvh] w-full flex-col gap-3.5 overflow-y-auto rounded-t-[32px] bg-white px-5 pt-3 pb-[34px] lg:max-w-[440px] lg:rounded-[32px] lg:px-8 lg:pt-8">
        <div className="bg-line-2 h-[5px] w-11 self-center rounded-full lg:hidden" />
        {children}
      </div>
    </div>
  );
}

export function Lock({ light = true }: { light?: boolean }) {
  const c = light ? '#fff' : '#1A1714';
  return (
    <span className="flex flex-col items-center" aria-hidden>
      <span
        className="h-2.5 w-3.5 rounded-t-lg border-[3px] border-b-0"
        style={{ borderColor: c }}
      />
      <span className="h-[18px] w-6 rounded" style={{ background: c }} />
    </span>
  );
}
