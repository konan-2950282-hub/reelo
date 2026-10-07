// 9:16 video thumbnail. Until real media exists it renders the design's
// striped placeholder; pass `src` to show an actual poster image.
import { cn } from '@/lib/utils';

export type ThumbStatus = '' | 'ready' | 'processing' | 'failed';

const TONES: [string, string][] = [
  ['#F6D3B5', '#F0C6A2'],
  ['#E2B08A', '#DAA47C'],
  ['#C88A63', '#BE7E57'],
  ['#9C6A4A', '#926042'],
  ['#FFD27A', '#FFC960'],
  ['#FFB08F', '#FFA27D'],
];

const SIZES = {
  sm: { mono: 'text-[8px]', cap: 'text-[10px]', rad: 'rounded-[14px]' },
  md: { mono: 'text-[10px]', cap: 'text-[13px]', rad: 'rounded-[14px]' },
  lg: { mono: 'text-[12px]', cap: 'text-[20px]', rad: 'rounded-[24px]' },
};

export function Thumb({
  who = 'visage',
  caption = '',
  tone = 0,
  status = '',
  dur = '',
  size = 'md',
  src,
  progress = 60,
  className,
}: {
  who?: string;
  caption?: string;
  tone?: number;
  status?: ThumbStatus;
  dur?: string;
  size?: keyof typeof SIZES;
  src?: string | null;
  progress?: number;
  className?: string;
}) {
  const t = TONES[Math.abs(tone) % TONES.length] ?? TONES[0]!;
  const dark = [2, 3].includes(Math.abs(tone) % 6);
  const s = SIZES[size];

  return (
    <div
      className={cn('relative aspect-[9/16] w-full overflow-hidden', s.rad, className)}
      style={{ background: `repeating-linear-gradient(135deg, ${t[0]} 0 12px, ${t[1]} 12px 24px)` }}
    >
      {src ? (
        <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div
          className={cn(
            'absolute inset-0 flex items-center justify-center p-[14%] text-center font-mono leading-[1.4] tracking-[.06em] uppercase',
            s.mono,
          )}
          style={{ color: dark ? 'rgba(255,255,255,.75)' : 'rgba(26,23,20,.5)' }}
        >
          {who}
        </div>
      )}
      {dur && (
        <div className="absolute top-2 right-2 rounded-full bg-[rgba(26,23,20,.7)] px-1.5 py-[3px] font-mono text-[10px] text-white">
          {dur}
        </div>
      )}
      {status === 'ready' && (
        <div className="bg-ready absolute top-2 left-2 rounded-full px-2 py-[3px] text-[10px] font-bold text-white">
          Prête
        </div>
      )}
      {caption && (
        <div className="absolute right-[8%] bottom-[14%] left-[8%] flex justify-center">
          <span
            className={cn(
              'text-ink font-display rounded-md bg-white px-2 py-1 text-center leading-[1.15] font-extrabold text-balance',
              s.cap,
            )}
          >
            {caption}
          </span>
        </div>
      )}
      {status === 'processing' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[rgba(26,23,20,.55)] p-3">
          <div className="bg-mango text-ink rounded-full px-2 py-[3px] text-[10px] font-bold">
            En cours
          </div>
          <div className="h-1 w-[70%] rounded-full bg-white/30">
            <div className="bg-mango h-full rounded-full" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}
      {status === 'failed' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[rgba(160,30,20,.55)] p-3 text-center">
          <div className="bg-fail rounded-full px-2 py-[3px] text-[10px] font-bold text-white">
            Échec
          </div>
          <div className="text-[11px] font-semibold text-white">Crédit rendu</div>
        </div>
      )}
    </div>
  );
}
