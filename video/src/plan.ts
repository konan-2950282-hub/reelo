// The "plan de montage": the JSON contract between the server (Claude writes it,
// the render job sends it) and the Remotion compositions. Keep it the single
// source of truth — the server validates with the same schema before rendering.
//
// Timeline model: one voice track (`voiceSrc`, cloned voice or the client's own
// audio) plays over the whole video. `avatar` scenes show the HeyGen/Kling clip
// MUTED — the server cuts the matching slice of the voice track and sends it to
// the avatar engine, so lips stay in sync with the global track.
import { zColor } from '@remotion/zod-types';
import { z } from 'zod';

export const TEMPLATES = ['pub', 'astuce', 'annonce', 'presentation', 'temoignage'] as const;
export type TemplateId = (typeof TEMPLATES)[number];

const durationSec = z.number().min(0.5).max(30);
const mediaSrc = z.string().min(1);

export const wordSchema = z.object({
  text: z.string().min(1),
  startMs: z.number().min(0),
  endMs: z.number().min(0),
});
export type Word = z.infer<typeof wordSchema>;

export const brandSchema = z.object({
  primary: zColor(),
  accent: zColor(),
  /** Client logo (Créateur / Pro only). */
  logoSrc: mediaSrc.optional(),
});
export type Brand = z.infer<typeof brandSchema>;

export const sceneSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('avatar'), durationSec, src: mediaSrc.optional() }),
  z.object({
    type: z.literal('title'),
    durationSec,
    kicker: z.string().max(30).optional(),
    text: z.string().min(1).max(80),
  }),
  z.object({
    type: z.literal('bullets'),
    durationSec,
    title: z.string().min(1).max(60),
    items: z.array(z.string().min(1).max(60)).min(1).max(4),
  }),
  z.object({
    type: z.literal('product'),
    durationSec,
    /** The real product photo — shown as-is because AI renders can warp logos/text. */
    imageSrc: mediaSrc.optional(),
    name: z.string().min(1).max(40),
    price: z.string().max(24).optional(),
  }),
  z.object({
    type: z.literal('quote'),
    durationSec,
    quote: z.string().min(1).max(140),
    author: z.string().min(1).max(40),
    stars: z.number().int().min(1).max(5),
  }),
  z.object({
    type: z.literal('cta'),
    durationSec,
    text: z.string().min(1).max(50),
    contact: z.string().max(40).optional(),
  }),
]);
export type Scene = z.infer<typeof sceneSchema>;

export const montagePlanSchema = z.object({
  template: z.enum(TEMPLATES),
  brand: brandSchema,
  /** Small "Fait avec Reelo" badge (Mini offer). */
  watermark: z.boolean(),
  voiceSrc: mediaSrc.optional(),
  captions: z.array(wordSchema),
  scenes: z.array(sceneSchema).min(1).max(12),
});
export type MontagePlan = z.infer<typeof montagePlanSchema>;

export const subtitlesPlanSchema = z.object({
  /** The client's own video (with its own audio). */
  videoSrc: mediaSrc.optional(),
  durationSec: z.number().min(1).max(180),
  brand: brandSchema,
  watermark: z.boolean(),
  captions: z.array(wordSchema),
});
export type SubtitlesPlan = z.infer<typeof subtitlesPlanSchema>;

export function sceneFrames(scene: Pick<Scene, 'durationSec'>, fps: number): number {
  return Math.max(1, Math.round(scene.durationSec * fps));
}

/** Sum of per-scene rounded frames, so the composition length matches the <Series>. */
export function planDurationInFrames(plan: Pick<MontagePlan, 'scenes'>, fps: number): number {
  return plan.scenes.reduce((sum, s) => sum + sceneFrames(s, fps), 0);
}

/** Seconds, for the per-offer cap (30 / 60 / 90 s) checked server-side. */
export function planDurationSec(plan: Pick<MontagePlan, 'scenes'>): number {
  return plan.scenes.reduce((sum, s) => sum + s.durationSec, 0);
}

/** Seconds of avatar on screen — the costly part (HeyGen bills per second). */
export function avatarSeconds(plan: Pick<MontagePlan, 'scenes'>): number {
  return plan.scenes.reduce((sum, s) => sum + (s.type === 'avatar' ? s.durationSec : 0), 0);
}
