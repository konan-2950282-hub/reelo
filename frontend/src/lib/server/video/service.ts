// Video generation: order (spend credits) → voice → HeyGen avatar → stored.
//
//   QUEUED  : make the audio (cloned voice via ElevenLabs, or the user's own
//             recording), then start HeyGen.            → AVATAR
//   AVATAR  : poll HeyGen; when done, copy the video to private storage. → READY
//   any     : too many errors / timeout / engine failure → FAILED + refund.
//
// advanceVideo() is idempotent and guarded by a short lease (lockedUntil) so
// the cron and the Studio's polling never run the same step twice; HeyGen
// also gets our video id as Idempotency-Key.
// Not wired yet: Remotion montage (subtitles, logo, music, watermark) — the
// finished video is HeyGen's 9:16 clip as is.
import 'server-only';
import type { PrismaClient, Video } from '@prisma/client';
import { createLogger } from '@/lib/server/logger';
import { getCreditSummary, refundCredits, spendCredits } from '@/lib/server/credits/service';
import { estimateSeconds } from '@/lib/server/scripts/generate';
import * as media from '@/lib/server/double/media';
import { isVideoModel, VIDEO_COST, type VideoModel } from '@/lib/reelo/offers';
import * as heygen from './engines/heygen';
import * as eleven from './engines/elevenlabs';
import * as storage from './storage';
import { recordUsage } from '@/lib/server/usage';

const log = createLogger();

export const MAX_ATTEMPTS = 3;
const LEASE_MS = 120_000;
/** HeyGen takes ~1.5 min for 11 s; anything past this is stuck. */
const AVATAR_TIMEOUT_MS = 30 * 60_000;
/** Spoken length may exceed the estimate a little. */
const LENGTH_TOLERANCE = 1.15;

/** Provider prices (micro-USD) for the per-video cost counter. */
export const PRICE = {
  heygenPerSecond: 38_500, // Avatar IV, 0.0385 $/s (measured 2026-10-08)
  elevenPerChar: 220, // Creator plan ≈ 22 $ / 100 000 characters (estimate)
};

export interface VideoDeps {
  heygen: Pick<typeof heygen, 'heygenConfigured' | 'startPhotoVideo' | 'getPhotoVideo'>;
  eleven: Pick<typeof eleven, 'elevenlabsConfigured' | 'cloneVoice' | 'speak'>;
  storage: Pick<
    typeof storage,
    'storeFromUrl' | 'storeBuffer' | 'signedVideoUrl' | 'deleteVideoAssets' | 'videoAssetId'
  >;
  media: Pick<typeof media, 'signedMediaUrl' | 'inspectUpload' | 'mediaPrefix' | 'deleteMedia'>;
  fetchBlob: (url: string) => Promise<Blob>;
  storageConfigured: () => boolean;
  recordUsage: typeof recordUsage;
}

export const defaultVideoDeps: VideoDeps = {
  heygen,
  eleven,
  storage,
  media,
  fetchBlob: async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`download ${res.status}`);
    return res.blob();
  },
  storageConfigured: () =>
    !!(
      process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
    ),
  recordUsage,
};

// ─── Order ───────────────────────────────────────────────────────────────

export type OrderInput =
  | { template: string; script: string; clipId?: undefined }
  | { template: string; clipId: string; script?: undefined };

export type OrderResult =
  | { ok: true; id: string }
  | {
      ok: false;
      status: number;
      code:
        | 'VIDEO_NOT_CONFIGURED'
        | 'DOUBLE_REQUIRED'
        | 'MODEL_NOT_IN_PLAN'
        | 'SCRIPT_TOO_LONG'
        | 'FORBIDDEN_MEDIA'
        | media.MediaProblem
        | 'INSUFFICIENT_CREDITS';
    };

function titleFrom(text: string): string {
  const first = text.trim().split(/(?<=[.!?])\s/)[0] ?? text;
  return first.length > 60 ? `${first.slice(0, 57).trimEnd()}…` : first;
}

export async function orderVideo(
  prisma: PrismaClient,
  userId: string,
  input: OrderInput,
  deps: VideoDeps = defaultVideoDeps,
): Promise<OrderResult> {
  const own = input.clipId !== undefined;
  if (
    !deps.storageConfigured() ||
    !deps.heygen.heygenConfigured() ||
    (!own && !deps.eleven.elevenlabsConfigured())
  ) {
    return { ok: false, status: 503, code: 'VIDEO_NOT_CONFIGURED' };
  }
  const double = await prisma.double.findUnique({ where: { userId } });
  if (!double?.photoId || !['SUBMITTED', 'READY'].includes(double.status)) {
    return { ok: false, status: 409, code: 'DOUBLE_REQUIRED' };
  }
  if (!own && !double.voiceId && !double.voiceRef) {
    return { ok: false, status: 409, code: 'DOUBLE_REQUIRED' };
  }

  const summary = await getCreditSummary(prisma, userId);
  const template = input.template;
  if (!isVideoModel(template) || !summary.rules.models.includes(template)) {
    return { ok: false, status: 403, code: 'MODEL_NOT_IN_PLAN' };
  }
  const maxS = summary.rules.maxSeconds;

  let clip: { id: string; format: string } | null = null;
  if (own) {
    if (!input.clipId.startsWith(deps.media.mediaPrefix(userId, 'clip'))) {
      return { ok: false, status: 403, code: 'FORBIDDEN_MEDIA' };
    }
    const check = await deps.media.inspectUpload('clip', input.clipId);
    if (!check.ok) return { ok: false, status: 422, code: check.problem };
    if ((check.seconds ?? 0) > maxS + 2) {
      await deps.media.deleteMedia('clip', [input.clipId]);
      return { ok: false, status: 422, code: 'TOO_LONG' };
    }
    clip = { id: input.clipId, format: check.format };
  } else if (estimateSeconds(input.script) > maxS * LENGTH_TOLERANCE) {
    return { ok: false, status: 422, code: 'SCRIPT_TOO_LONG' };
  }

  const cost = VIDEO_COST.classic;
  const video = await prisma.video.create({
    data: {
      userId,
      template,
      title: own ? 'Ma vidéo' : titleFrom(input.script),
      script: own ? null : input.script.trim(),
      audioSource: own ? 'OWN' : 'CLONE',
      clipId: clip?.id ?? null,
      clipFormat: clip?.format ?? null,
      credits: cost,
    },
    select: { id: true },
  });
  const spent = await spendCredits(prisma, {
    userId,
    cost,
    refType: 'video',
    refId: video.id,
    note: template,
  });
  if (!spent.ok) {
    await prisma.video.delete({ where: { id: video.id } });
    return { ok: false, status: 402, code: 'INSUFFICIENT_CREDITS' };
  }
  return { ok: true, id: video.id };
}

// ─── Advance ─────────────────────────────────────────────────────────────

async function claim(prisma: PrismaClient, id: string): Promise<boolean> {
  const now = new Date();
  const r = await prisma.video.updateMany({
    where: {
      id,
      status: { in: ['QUEUED', 'AVATAR'] },
      OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
    },
    data: { lockedUntil: new Date(now.getTime() + LEASE_MS) },
  });
  return r.count === 1;
}

/** FAILED + refund (idempotent: refundCredits refunds a refId at most once). */
export async function failVideo(
  prisma: PrismaClient,
  v: Pick<Video, 'id' | 'userId'>,
  reason: string,
): Promise<void> {
  await prisma.video.update({
    where: { id: v.id },
    data: { status: 'FAILED', error: reason.slice(0, 500), lockedUntil: null },
  });
  await refundCredits(prisma, { userId: v.userId, refType: 'video', refId: v.id });
  log.warn('[video] failed, credits refunded', { videoId: v.id, reason });
}

/** The audio HeyGen will lip-sync: user's recording, or the script in the cloned voice. */
async function audioFor(
  prisma: PrismaClient,
  v: Video,
  deps: VideoDeps,
): Promise<{ id: string; format: string; kind: 'clip' | 'tts' }> {
  if (v.audioSource === 'OWN') {
    if (!v.clipId || !v.clipFormat) throw new Error('missing clip');
    return { id: v.clipId, format: v.clipFormat, kind: 'clip' };
  }
  if (v.audioId && v.audioFormat) return { id: v.audioId, format: v.audioFormat, kind: 'tts' };

  const double = await prisma.double.findUnique({ where: { userId: v.userId } });
  if (!double) throw new Error('double deleted');
  let voiceRef = double.voiceRef;
  if (!voiceRef) {
    if (!double.voiceId || !double.voiceFormat) throw new Error('no voice sample');
    const sample = await deps.fetchBlob(
      deps.media.signedMediaUrl('voice', double.voiceId, double.voiceFormat),
    );
    voiceRef = await deps.eleven.cloneVoice(
      `reelo-${v.userId}`,
      sample,
      'voice.mp3', // signedMediaUrl delivers audio as MP3
    );
    await prisma.double.update({ where: { userId: v.userId }, data: { voiceRef } });
  }
  const text = v.script ?? '';
  const mp3 = await deps.eleven.speak(voiceRef, text);
  await deps.recordUsage(prisma, {
    userId: v.userId,
    refType: 'video',
    refId: v.id,
    provider: 'elevenlabs',
    model: eleven.TTS_MODEL,
    units: text.length,
    unit: 'character',
    costMicroUsd: text.length * PRICE.elevenPerChar,
  });
  const id = deps.storage.videoAssetId(v.userId, v.id, 'voice');
  const { format } = await deps.storage.storeBuffer(id, mp3);
  await prisma.video.update({ where: { id: v.id }, data: { audioId: id, audioFormat: format } });
  return { id, format, kind: 'tts' };
}

async function stepQueued(prisma: PrismaClient, v: Video, deps: VideoDeps): Promise<void> {
  const double = await prisma.double.findUnique({ where: { userId: v.userId } });
  if (!double?.photoId || !double.photoFormat) {
    await failVideo(prisma, v, 'double deleted');
    return;
  }
  const audio = await audioFor(prisma, v, deps);
  const audioUrl =
    audio.kind === 'clip'
      ? deps.media.signedMediaUrl('clip', audio.id, audio.format)
      : deps.storage.signedVideoUrl(audio.id, audio.format);
  const { jobId } = await deps.heygen.startPhotoVideo({
    imageUrl: deps.media.signedMediaUrl('photo', double.photoId, double.photoFormat),
    audioUrl,
    idempotencyKey: v.id,
  });
  await prisma.video.update({
    where: { id: v.id },
    data: { status: 'AVATAR', avatarJobId: jobId, avatarAt: new Date() },
  });
}

async function stepAvatar(prisma: PrismaClient, v: Video, deps: VideoDeps): Promise<void> {
  if (!v.avatarJobId) {
    await failVideo(prisma, v, 'missing avatar job');
    return;
  }
  const job = await deps.heygen.getPhotoVideo(v.avatarJobId);
  if (job.state === 'failed') {
    await failVideo(prisma, v, `heygen: ${job.reason}`);
    return;
  }
  if (job.state === 'running') {
    if (v.avatarAt && Date.now() - v.avatarAt.getTime() > AVATAR_TIMEOUT_MS) {
      await failVideo(prisma, v, 'heygen timeout');
    }
    return;
  }
  const id = deps.storage.videoAssetId(v.userId, v.id, 'final');
  const { format } = await deps.storage.storeFromUrl(id, job.videoUrl);
  if (job.seconds) {
    await deps.recordUsage(prisma, {
      userId: v.userId,
      refType: 'video',
      refId: v.id,
      provider: 'heygen',
      model: 'avatar_iv',
      units: job.seconds,
      unit: 'second',
      costMicroUsd: job.seconds * PRICE.heygenPerSecond,
    });
  }
  await prisma.video.update({
    where: { id: v.id },
    data: {
      status: 'READY',
      videoAssetId: id,
      videoFormat: format,
      durationS: job.seconds,
      readyAt: new Date(),
    },
  });
}

/** Run the next step of one video. Errors are counted; the 3rd one fails it. */
export async function advanceVideo(
  prisma: PrismaClient,
  id: string,
  deps: VideoDeps = defaultVideoDeps,
): Promise<void> {
  if (!(await claim(prisma, id))) return;
  const v = await prisma.video.findUniqueOrThrow({ where: { id } });
  try {
    if (v.status === 'QUEUED') await stepQueued(prisma, v, deps);
    else if (v.status === 'AVATAR') await stepAvatar(prisma, v, deps);
  } catch (e) {
    const attempts = v.attempts + 1;
    log.error('[video] step failed', { videoId: id, status: v.status, attempts, err: String(e) });
    if (attempts >= MAX_ATTEMPTS) {
      await failVideo(prisma, v, String(e));
      return;
    }
    await prisma.video.update({ where: { id }, data: { attempts } });
  } finally {
    await prisma.video.updateMany({
      where: { id, status: { in: ['QUEUED', 'AVATAR'] } },
      data: { lockedUntil: null },
    });
  }
}

/** Cron: oldest-touched first. */
export async function advanceDueVideos(
  prisma: PrismaClient,
  batch = 10,
  deps: VideoDeps = defaultVideoDeps,
): Promise<{ checked: number }> {
  const due = await prisma.video.findMany({
    where: { status: { in: ['QUEUED', 'AVATAR'] } },
    orderBy: { updatedAt: 'asc' },
    take: batch,
    select: { id: true },
  });
  for (const { id } of due) await advanceVideo(prisma, id, deps);
  return { checked: due.length };
}

// ─── Read / delete ───────────────────────────────────────────────────────

export interface VideoView {
  id: string;
  title: string;
  template: VideoModel;
  status: 'PROCESSING' | 'READY' | 'FAILED';
  step: 'voice' | 'face' | 'done' | 'failed';
  durationS: number | null;
  videoUrl: string | null;
  posterUrl: string | null;
  createdAt: string;
  refunded: boolean;
}

export function toView(v: Video, deps: Pick<VideoDeps, 'storage'> = defaultVideoDeps): VideoView {
  const ready = v.status === 'READY' && !!v.videoAssetId && !!v.videoFormat;
  const url = (format: string) => {
    try {
      return deps.storage.signedVideoUrl(v.videoAssetId ?? '', format);
    } catch {
      return null;
    }
  };
  return {
    id: v.id,
    title: v.title,
    template: (isVideoModel(v.template) ? v.template : 'pub') as VideoModel,
    status: ready ? 'READY' : v.status === 'FAILED' ? 'FAILED' : 'PROCESSING',
    step: ready
      ? 'done'
      : v.status === 'FAILED'
        ? 'failed'
        : v.status === 'AVATAR'
          ? 'face'
          : 'voice',
    durationS: v.durationS,
    videoUrl: ready ? url(v.videoFormat ?? 'mp4') : null,
    posterUrl: ready ? url('jpg') : null,
    createdAt: v.createdAt.toISOString(),
    refunded: v.status === 'FAILED',
  };
}

export async function deleteVideo(
  prisma: PrismaClient,
  userId: string,
  id: string,
  deps: VideoDeps = defaultVideoDeps,
): Promise<{ ok: true } | { ok: false; status: number; code: 'NOT_FOUND' | 'DELETE_FAILED' }> {
  const v = await prisma.video.findFirst({ where: { id, userId } });
  if (!v) return { ok: false, status: 404, code: 'NOT_FOUND' };
  const ids = [v.videoAssetId, v.audioId].filter((x): x is string => !!x);
  if (ids.length && deps.storageConfigured() && !(await deps.storage.deleteVideoAssets(ids))) {
    return { ok: false, status: 502, code: 'DELETE_FAILED' };
  }
  if (v.clipId && deps.storageConfigured()) await deps.media.deleteMedia('clip', [v.clipId]);
  await prisma.video.delete({ where: { id: v.id } });
  return { ok: true };
}
