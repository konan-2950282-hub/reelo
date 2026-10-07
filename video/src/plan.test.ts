import { describe, expect, it } from 'vitest';
import { paginateCaptions, spreadWords } from './captions';
import { DEMO_PLANS, DEMO_SUBTITLES } from './fixtures';
import {
  avatarSeconds,
  montagePlanSchema,
  planDurationInFrames,
  planDurationSec,
  subtitlesPlanSchema,
  TEMPLATES,
} from './plan';
import { COLORS, readableOn, templateLook } from './theme';

describe('demo plans', () => {
  it.each(TEMPLATES)('%s is a valid plan', (id) => {
    expect(montagePlanSchema.safeParse(DEMO_PLANS[id]).success).toBe(true);
  });

  it('subtitles demo is valid', () => {
    expect(subtitlesPlanSchema.safeParse(DEMO_SUBTITLES).success).toBe(true);
  });

  it('Mini templates fit in 30 s, the others in 60 s', () => {
    expect(planDurationSec(DEMO_PLANS.pub)).toBeLessThanOrEqual(30);
    expect(planDurationSec(DEMO_PLANS.annonce)).toBeLessThanOrEqual(30);
    for (const id of TEMPLATES) expect(planDurationSec(DEMO_PLANS[id])).toBeLessThanOrEqual(60);
  });

  it('keeps the avatar to ~10 s per video (cost assumption of the pricing spec)', () => {
    for (const id of TEMPLATES) expect(avatarSeconds(DEMO_PLANS[id])).toBeLessThanOrEqual(11);
  });
});

describe('plan schema', () => {
  const base = DEMO_PLANS.pub;

  it('rejects an empty scene list', () => {
    expect(montagePlanSchema.safeParse({ ...base, scenes: [] }).success).toBe(false);
  });

  it('rejects an unknown template', () => {
    expect(montagePlanSchema.safeParse({ ...base, template: 'mariage' }).success).toBe(false);
  });

  it('rejects more than 4 bullet items', () => {
    const scenes = [
      { type: 'bullets', durationSec: 5, title: 'x', items: ['a', 'b', 'c', 'd', 'e'] },
    ];
    expect(montagePlanSchema.safeParse({ ...base, scenes }).success).toBe(false);
  });
});

describe('planDurationInFrames', () => {
  it('sums per-scene rounded frames', () => {
    const scenes = [
      { type: 'avatar' as const, durationSec: 1.01 },
      { type: 'avatar' as const, durationSec: 1.01 },
    ];
    // 30.3 → 30 per scene, so 60 (not round(60.6) = 61) to match <Series>.
    expect(planDurationInFrames({ scenes }, 30)).toBe(60);
  });
});

describe('paginateCaptions', () => {
  const w = (text: string, startMs: number, endMs: number) => ({ text, startMs, endMs });

  it('groups at most 3 words per page', () => {
    const words = ['a', 'b', 'c', 'd'].map((t, i) => w(t, i * 200, i * 200 + 180));
    expect(paginateCaptions(words).map((p) => p.words.length)).toEqual([3, 1]);
  });

  it('breaks after sentence-ending punctuation', () => {
    const pages = paginateCaptions([w('Salut.', 0, 300), w('Ça', 320, 500), w('va', 520, 700)]);
    expect(pages.map((p) => p.words.map((x) => x.text).join(' '))).toEqual(['Salut.', 'Ça va']);
  });

  it('breaks on a long silence', () => {
    const pages = paginateCaptions([w('un', 0, 200), w('deux', 1500, 1700)]);
    expect(pages).toHaveLength(2);
  });

  it('never overlaps the next page and lingers when nothing follows', () => {
    const pages = paginateCaptions([w('a.', 0, 200), w('b', 300, 500)]);
    expect(pages[0]!.endMs).toBe(300);
    expect(pages[1]!.endMs).toBe(900);
  });
});

describe('spreadWords', () => {
  it('covers the window in order without gaps', () => {
    const words = spreadWords('un deux trois', 1000, 2000);
    expect(words[0]!.startMs).toBe(1000);
    expect(words[2]!.endMs).toBe(2000);
    expect(words[1]!.startMs).toBe(words[0]!.endMs);
  });
});

describe('readableOn / templateLook', () => {
  it('picks ink on light backgrounds and white on dark ones', () => {
    expect(readableOn(COLORS.cream)).toBe(COLORS.ink);
    expect(readableOn(COLORS.mango)).toBe(COLORS.ink);
    expect(readableOn(COLORS.ink)).toBe(COLORS.white);
    expect(readableOn('rgb(46, 125, 79)')).toBe(COLORS.white);
  });

  it('follows the client brand on the pub template', () => {
    const look = templateLook('pub', { primary: '#2E7D4F', accent: '#F2B33D' });
    expect(look.bg).toBe('#2E7D4F');
    expect(look.fg).toBe(COLORS.white);
    expect(look.accentFg).toBe(COLORS.ink);
  });
});
