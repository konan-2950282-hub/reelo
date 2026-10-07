// Free trial ("moment waouh" before the paywall): the double's photo says a
// fixed ~4 s sentence in the user's own recorded voice, rendered by HeyGen
// Avatar IV. Guard rails from the spec: 1 trial per verified account, a global
// daily cap (default 50, env TRIAL_DAILY_CAP), every paid second recorded in
// ProviderUsage. Status is polled by the page (no cron): each GET checks
// HeyGen at most every POLL_MS.
import 'server-only';
import type { PrismaClient } from '@prisma/client';
import { createLogger } from '@/lib/server/logger';
import { CONSENT_TEXT } from '@/lib/server/double/service';
import type { MediaProblem } from '@/lib/server/double/media';
import * as heygen from '@/lib/server/video/engines/heygen';
import { recordUsage } from '@/lib/server/usage';
import * as media from './media';

const log = createLogger();

export const TRIAL_SENTENCE = 'Salut ! C’est moi, version Reelo !';
/** Avatar IV, photo avatar, API pay-as-you-go: 2.31 $/min. */
export const AVATAR_IV_MICRO_USD_PER_SECOND = 38_500;
const DEFAULT_DAILY_CAP = 50;
const POLL_MS = 5_000;

export function trialDailyCap(): number {
  const n = Number(process.env.TRIAL_DAILY_CAP);
  return process.env.TRIAL_DAILY_CAP && Number.isInteger(n) && n >= 0 ? n : DEFAULT_DAILY_CAP;
}

export interface TrialDeps {
  heygenConfigured: typeof heygen.heygenConfigured;
  startPhotoVideo: typeof heygen.startPhotoVideo;
  getPhotoVideo: typeof heygen.getPhotoVideo;
  inspectVoice: typeof media.inspectVoice;
  deleteVoice: typeof media.deleteVoice;
  voicePrefix: typeof media.voicePrefix;
  engineVoiceUrl: typeof media.engineVoiceUrl;
  enginePhotoUrl: typeof media.enginePhotoUrl;
  now: () => Date;
}

const defaultDeps: TrialDeps = { ...heygen, ...media, now: () => new Date() };

export interface TrialView {
  status: 'NONE' | 'PENDING' | 'READY' | 'FAILED';
  videoUrl: string | null;
  sentence: string;
}

const view = (status: TrialView['status'], videoUrl: string | null = null): TrialView => ({
  status,
  videoUrl,
  sentence: TRIAL_SENTENCE,
});

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export type StartError =
  | 'CONSENT_REQUIRED'
  | 'TRIAL_USED'
  | 'PHOTO_REQUIRED'
  | 'FORBIDDEN_MEDIA'
  | 'TRIAL_DAILY_LIMIT'
  | 'TRIAL_UNAVAILABLE'
  | 'TRIAL_PROVIDER_ERROR'
  | MediaProblem;

export type StartResult =
  | { ok: true; trial: TrialView }
  | { ok: false; status: number; code: StartError };

export async function startTrial(
  prisma: PrismaClient,
  userId: string,
  input: { voicePublicId: string; consent: boolean; ip: string | null },
  deps: TrialDeps = defaultDeps,
): Promise<StartResult> {
  if (!input.consent) return { ok: false, status: 400, code: 'CONSENT_REQUIRED' };
  if (!deps.heygenConfigured()) return { ok: false, status: 503, code: 'TRIAL_UNAVAILABLE' };

  const existing = await prisma.trial.findUnique({ where: { userId } });
  if (existing && existing.status !== 'FAILED') {
    return { ok: false, status: 409, code: 'TRIAL_USED' };
  }
  const double = await prisma.double.findUnique({ where: { userId } });
  if (!double?.photoId) return { ok: false, status: 409, code: 'PHOTO_REQUIRED' };

  const voiceId = input.voicePublicId;
  if (!voiceId.startsWith(deps.voicePrefix(userId)) || voiceId.includes('..')) {
    return { ok: false, status: 403, code: 'FORBIDDEN_MEDIA' };
  }
  const check = await deps.inspectVoice(voiceId);
  if (!check.ok) {
    if (check.problem !== 'NOT_FOUND') await deps.deleteVoice(voiceId);
    return { ok: false, status: 422, code: check.problem };
  }

  // Reserve today's slot. The advisory lock serializes concurrent starts so
  // two requests can't both see "49 used" and push the day to 51.
  const now = deps.now();
  const data = {
    status: 'PENDING',
    voiceId,
    voiceFormat: check.format,
    providerJobId: null,
    failureCode: null,
    seconds: null,
    consentAt: now,
    consentText: CONSENT_TEXT,
    consentIp: input.ip,
    checkedAt: null,
    readyAt: null,
    createdAt: now, // a retried FAILED trial counts for today
  };
  const reserved = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('reelo:trial-daily-cap'))`;
    const used = await tx.trial.count({
      where: { createdAt: { gte: startOfUtcDay(now) }, status: { not: 'FAILED' } },
    });
    if (used >= trialDailyCap()) return null;
    return tx.trial.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  });
  if (!reserved) {
    await deps.deleteVoice(voiceId);
    return { ok: false, status: 429, code: 'TRIAL_DAILY_LIMIT' };
  }
  if (existing?.voiceId && existing.voiceId !== voiceId) await deps.deleteVoice(existing.voiceId);

  try {
    const { jobId } = await deps.startPhotoVideo({
      imageUrl: deps.enginePhotoUrl(double.photoId),
      audioUrl: deps.engineVoiceUrl(voiceId),
      // Unique per attempt: a retry after FAILED must start a new render.
      idempotencyKey: `trial-${reserved.id}-${now.getTime()}`,
    });
    await prisma.trial.update({
      where: { id: reserved.id },
      data: { providerJobId: jobId, checkedAt: deps.now() },
    });
  } catch (e) {
    log.error('[trial] HeyGen start failed', { userId, err: String(e) });
    await prisma.trial.update({
      where: { id: reserved.id },
      data: { status: 'FAILED', failureCode: 'PROVIDER_ERROR' },
    });
    return { ok: false, status: 502, code: 'TRIAL_PROVIDER_ERROR' };
  }
  return { ok: true, trial: view('PENDING') };
}

export async function getTrial(
  prisma: PrismaClient,
  userId: string,
  deps: TrialDeps = defaultDeps,
): Promise<TrialView> {
  const t = await prisma.trial.findUnique({ where: { userId } });
  if (!t) return view('NONE');
  if (t.status === 'FAILED') return view('FAILED');
  if (!deps.heygenConfigured() || !t.providerJobId) return view(t.status as TrialView['status']);

  const now = deps.now();
  if (t.status === 'PENDING' && t.checkedAt && now.getTime() - t.checkedAt.getTime() < POLL_MS) {
    return view('PENDING');
  }

  let job: heygen.JobState;
  try {
    job = await deps.getPhotoVideo(t.providerJobId);
  } catch (e) {
    log.warn('[trial] HeyGen status failed', { userId, err: String(e) });
    return view(t.status as TrialView['status']);
  }

  if (t.status === 'READY') {
    // The stored row is final; HeyGen's URL expires, so hand out a fresh one.
    return view('READY', job.state === 'done' ? job.videoUrl : null);
  }
  if (job.state === 'running') {
    await prisma.trial.update({ where: { id: t.id }, data: { checkedAt: now } });
    return view('PENDING');
  }
  if (job.state === 'failed') {
    log.warn('[trial] HeyGen render failed', { userId, reason: job.reason });
    await prisma.trial.update({
      where: { id: t.id },
      data: { status: 'FAILED', failureCode: job.reason.slice(0, 120), checkedAt: now },
    });
    return view('FAILED');
  }

  // Flip to READY exactly once (status guard) and record the cost with it.
  const seconds = job.seconds ?? 0;
  await prisma.$transaction(async (tx) => {
    const flipped = await tx.trial.updateMany({
      where: { id: t.id, status: 'PENDING' },
      data: { status: 'READY', seconds, readyAt: now, checkedAt: now },
    });
    if (flipped.count === 1) {
      await recordUsage(tx, {
        userId,
        refType: 'trial',
        refId: t.id,
        provider: 'heygen',
        model: 'avatar_iv',
        units: seconds,
        unit: 'second',
        costMicroUsd: seconds * AVATAR_IV_MICRO_USD_PER_SECOND,
      });
    }
  });
  return view('READY', job.videoUrl);
}
