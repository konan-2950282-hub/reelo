// Word timings → short caption "pages" (TikTok-style: 1–3 words at a time).
import type { Word } from './plan';

export interface CaptionPage {
  startMs: number;
  endMs: number;
  words: Word[];
}

export interface PaginateOptions {
  maxWords?: number;
  /** A silence longer than this starts a new page. */
  maxGapMs?: number;
  /** How long a page may linger after its last word if nothing follows. */
  holdMs?: number;
}

export function paginateCaptions(
  words: readonly Word[],
  opts: PaginateOptions = {},
): CaptionPage[] {
  const { maxWords = 3, maxGapMs = 600, holdMs = 400 } = opts;
  const groups: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    const last = cur[cur.length - 1];
    const breakHere =
      last !== undefined &&
      (cur.length >= maxWords || w.startMs - last.endMs > maxGapMs || /[.!?…]$/.test(last.text));
    if (breakHere) {
      groups.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length > 0) groups.push(cur);

  return groups.map((g, i) => {
    const startMs = g[0]!.startMs;
    const lastEnd = g[g.length - 1]!.endMs;
    const next = groups[i + 1]?.[0];
    const endMs = next ? Math.min(next.startMs, lastEnd + holdMs) : lastEnd + holdMs;
    return { startMs, endMs: Math.max(endMs, lastEnd), words: g };
  });
}

/** Evenly spread a sentence's words over [startMs, endMs], weighted by length. Demo/fallback only. */
export function spreadWords(text: string, startMs: number, endMs: number): Word[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  const weights = tokens.map((t) => t.length + 2);
  const total = weights.reduce((a, b) => a + b, 0);
  const span = Math.max(0, endMs - startMs);
  let t = startMs;
  return tokens.map((token, i) => {
    const d = (span * weights[i]!) / total;
    const w = { text: token, startMs: Math.round(t), endMs: Math.round(t + d) };
    t += d;
    return w;
  });
}
