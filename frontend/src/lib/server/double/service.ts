// The user's double: attach uploaded media, submit with consent, read, delete.
// Cloning (HeyGen avatar + ElevenLabs voice) is not wired yet, so a submitted
// double stays SUBMITTED ("en préparation") until that job exists.
import 'server-only';
import type { PrismaClient } from '@prisma/client';
import { createLogger } from '@/lib/server/logger';
import { getCreditSummary } from '@/lib/server/credits/service';
import * as media from './media';
import type { DoubleMediaKind, MediaProblem } from './media';

const log = createLogger();

export type MediaDeps = Pick<
  typeof media,
  'inspectUpload' | 'deleteMedia' | 'signedMediaUrl' | 'mediaPrefix'
>;
const defaultDeps: MediaDeps = media;

const FIELDS = {
  photo: { id: 'photoId', format: 'photoFormat' },
  voice: { id: 'voiceId', format: 'voiceFormat' },
  selfie: { id: 'selfieId', format: 'selfieFormat' },
} as const satisfies Record<DoubleMediaKind, { id: string; format: string }>;

/** Exact sentence the user agrees to — stored with the consent. */
export const CONSENT_TEXT = 'Je confirme que c’est mon visage et ma voix.';

export type AttachResult =
  | { ok: true }
  | { ok: false; status: number; code: 'FORBIDDEN_MEDIA' | MediaProblem };

export async function attachMedia(
  prisma: PrismaClient,
  userId: string,
  kind: DoubleMediaKind,
  publicId: string,
  deps: MediaDeps = defaultDeps,
): Promise<AttachResult> {
  // Only assets signed for THIS user and THIS kind can be claimed.
  if (!publicId.startsWith(deps.mediaPrefix(userId, kind)) || publicId.includes('..')) {
    return { ok: false, status: 403, code: 'FORBIDDEN_MEDIA' };
  }
  const check = await deps.inspectUpload(kind, publicId);
  if (!check.ok) {
    if (check.problem !== 'NOT_FOUND') await deps.deleteMedia(kind, [publicId]);
    return { ok: false, status: 422, code: check.problem };
  }

  const f = FIELDS[kind];
  const previous = await prisma.double.findUnique({ where: { userId } });
  const data = {
    [f.id]: publicId,
    [f.format]: check.format,
    ...(kind === 'voice' ? { voiceSeconds: check.seconds } : {}),
    // New media → the double must be re-submitted (and re-cloned).
    status: 'DRAFT',
    consentAt: null,
    submittedAt: null,
    readyAt: null,
  };
  await prisma.double.upsert({ where: { userId }, create: { userId, ...data }, update: data });

  const old = previous?.[f.id];
  if (old && old !== publicId && !(await deps.deleteMedia(kind, [old]))) {
    log.warn('[double] old media not deleted', { userId, kind, publicId: old });
  }
  return { ok: true };
}

export type SubmitResult =
  | { ok: true }
  | {
      ok: false;
      status: number;
      code: 'DOUBLE_INCOMPLETE' | 'PLAN_REQUIRED' | 'CONSENT_REQUIRED';
    };

export async function submitDouble(
  prisma: PrismaClient,
  userId: string,
  input: { consent: boolean; ip: string | null },
): Promise<SubmitResult> {
  if (!input.consent) return { ok: false, status: 400, code: 'CONSENT_REQUIRED' };
  const d = await prisma.double.findUnique({ where: { userId } });
  if (!d?.photoId || !d.voiceId || !d.selfieId) {
    return { ok: false, status: 409, code: 'DOUBLE_INCOMPLETE' };
  }
  // Creating a double costs us money (avatar + voice cloning): paid users only.
  const summary = await getCreditSummary(prisma, userId);
  if (!summary.plan) return { ok: false, status: 402, code: 'PLAN_REQUIRED' };

  const now = new Date();
  await prisma.double.update({
    where: { userId },
    data: {
      status: 'SUBMITTED',
      consentAt: now,
      consentText: CONSENT_TEXT,
      consentIp: input.ip,
      submittedAt: now,
    },
  });
  return { ok: true };
}

export interface DoubleView {
  status: 'NONE' | 'DRAFT' | 'SUBMITTED' | 'READY' | 'FAILED';
  has: Record<DoubleMediaKind, boolean>;
  photoUrl: string | null;
  voiceUrl: string | null;
  voiceSeconds: number | null;
  submittedAt: string | null;
  readyAt: string | null;
}

export async function getDouble(
  prisma: PrismaClient,
  userId: string,
  deps: MediaDeps = defaultDeps,
): Promise<DoubleView> {
  const d = await prisma.double.findUnique({ where: { userId } });
  if (!d) {
    return {
      status: 'NONE',
      has: { photo: false, voice: false, selfie: false },
      photoUrl: null,
      voiceUrl: null,
      voiceSeconds: null,
      submittedAt: null,
      readyAt: null,
    };
  }
  const url = (kind: DoubleMediaKind, id: string | null, format: string | null) => {
    if (!id || !format) return null;
    try {
      return deps.signedMediaUrl(kind, id, format);
    } catch {
      return null; // storage not configured
    }
  };
  return {
    status: d.status as DoubleView['status'],
    has: { photo: !!d.photoId, voice: !!d.voiceId, selfie: !!d.selfieId },
    photoUrl: url('photo', d.photoId, d.photoFormat),
    voiceUrl: url('voice', d.voiceId, d.voiceFormat),
    voiceSeconds: d.voiceSeconds,
    submittedAt: d.submittedAt?.toISOString() ?? null,
    readyAt: d.readyAt?.toISOString() ?? null,
  };
}

/**
 * Erase the double: media first, then the row. If Cloudinary refuses we keep
 * the row so the user can retry — never report "deleted" while files remain.
 */
export async function deleteDouble(
  prisma: PrismaClient,
  userId: string,
  deps: MediaDeps = defaultDeps,
): Promise<{ ok: true } | { ok: false; status: number; code: 'DELETE_FAILED' }> {
  const d = await prisma.double.findUnique({ where: { userId } });
  if (!d) return { ok: true };
  for (const kind of ['photo', 'voice', 'selfie'] as const) {
    const id = d[FIELDS[kind].id];
    if (id && !(await deps.deleteMedia(kind, [id]))) {
      log.error('[double] media delete failed', { userId, kind });
      return { ok: false, status: 502, code: 'DELETE_FAILED' };
    }
  }
  await prisma.double.delete({ where: { userId } });
  return { ok: true };
}
