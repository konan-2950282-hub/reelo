// Reelo palette (mirrors frontend/src/app/globals.css) + per-template looks.
import type { Brand, TemplateId } from './plan';

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

export const COLORS = {
  brand: '#FF5A1F',
  mango: '#FFC23D',
  ink: '#1A1714',
  cream: '#FFF8F1',
  peach: '#FFE7D6',
  white: '#FFFFFF',
} as const;

export const DEFAULT_BRAND: Brand = { primary: COLORS.brand, accent: COLORS.mango };

/** Area kept free at the bottom of every scene for captions + watermark. */
export const SAFE_BOTTOM = 620;

function parseColor(color: string): [number, number, number] | null {
  const c = color.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(c)?.[1];
  if (hex) {
    const full =
      hex.length === 3 || hex.length === 4
        ? hex
            .slice(0, 3)
            .split('')
            .map((d) => d + d)
            .join('')
        : hex.slice(0, 6);
    if (full.length !== 6) return null;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(c);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}

/** WCAG relative luminance (0 = black, 1 = white). Unknown formats count as dark. */
export function luminance(color: string): number {
  const rgb = parseColor(color);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Ink or white, whichever reads better on `bg` — client brand colors can be anything. */
export function readableOn(bg: string): string {
  return luminance(bg) > 0.4 ? COLORS.ink : COLORS.white;
}

export interface Look {
  bg: string;
  fg: string;
  /** Highlight color: chips, active caption word, price tag. */
  accent: string;
  accentFg: string;
  kicker: string;
}

const KICKERS: Record<TemplateId, string> = {
  pub: 'NOUVEAU',
  astuce: 'ASTUCE',
  annonce: 'ANNONCE',
  presentation: 'PRÉSENTATION',
  temoignage: 'AVIS CLIENT',
};

export function templateLook(template: TemplateId, brand: Brand): Look {
  const pick = (bg: string, accent: string): Look => ({
    bg,
    fg: readableOn(bg),
    accent,
    accentFg: readableOn(accent),
    kicker: KICKERS[template],
  });
  switch (template) {
    case 'pub':
      return pick(brand.primary, brand.accent);
    case 'annonce':
      return pick(brand.accent, brand.primary);
    case 'astuce':
      return pick(COLORS.cream, brand.primary);
    case 'presentation':
      return pick(COLORS.ink, brand.primary);
    case 'temoignage':
      return pick(COLORS.peach, brand.primary);
  }
}
