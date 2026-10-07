'use client';

// Stepper header used by the multi-step flows (Création du double, Studio).
export function Steps({
  step,
  total,
  title,
  onBack,
  onClose,
}: {
  step: number;
  total: number;
  title?: string;
  onBack?: () => void;
  onClose?: () => void;
}) {
  const label = title ? `Étape ${step} sur ${total} · ${title}` : `Étape ${step} sur ${total}`;
  return (
    <div className="flex flex-none flex-col gap-3.5 px-5 pt-1.5 pb-3.5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="Retour"
          className="shadow-[inset_0_0_0_1.5px_#F0E4D7] flex h-10 w-10 items-center justify-center rounded-full bg-white text-lg font-bold disabled:opacity-40"
          disabled={!onBack}
        >
          ←
        </button>
        <div className="text-ink-soft text-sm font-bold">{label}</div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="text-muted-2 flex h-10 w-10 items-center justify-center text-xl"
        >
          ✕
        </button>
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <div
            key={i}
            className={`h-1.5 flex-1 rounded-full ${i < step ? 'bg-brand' : 'bg-line'}`}
          />
        ))}
      </div>
    </div>
  );
}
