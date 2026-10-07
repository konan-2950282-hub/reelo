import { prismaMock } from '@/test-utils/prisma-mock';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/server/credits/service', () => ({ getCreditSummary: vi.fn() }));
vi.mock('./media', () => ({}));

import { getCreditSummary } from '@/lib/server/credits/service';
import { attachMedia, deleteDouble, getDouble, submitDouble, type MediaDeps } from './service';

const deps = (over: Partial<MediaDeps> = {}): MediaDeps => ({
  mediaPrefix: (userId, kind) => `reelo/doubles/${userId}/${kind}-`,
  inspectUpload: vi.fn(async () => ({
    ok: true as const,
    format: 'jpg',
    bytes: 1000,
    seconds: 42,
  })),
  deleteMedia: vi.fn(async () => true),
  signedMediaUrl: vi.fn((_k, id: string) => `https://signed/${id}`),
  ...over,
});
const full = {
  userId: 'u1',
  status: 'DRAFT',
  photoId: 'reelo/doubles/u1/photo-a',
  photoFormat: 'jpg',
  voiceId: 'reelo/doubles/u1/voice-a',
  voiceFormat: 'webm',
  voiceSeconds: 42,
  selfieId: 'reelo/doubles/u1/selfie-a',
  selfieFormat: 'mp4',
  submittedAt: null,
  readyAt: null,
};

beforeEach(() => vi.clearAllMocks());

describe('attachMedia', () => {
  it('refuses an asset signed for another user', async () => {
    const d = deps();
    const r = await attachMedia(prismaMock as never, 'u1', 'photo', 'reelo/doubles/u2/photo-x', d);
    expect(r).toEqual({ ok: false, status: 403, code: 'FORBIDDEN_MEDIA' });
    expect(d.inspectUpload).not.toHaveBeenCalled();
  });

  it('refuses a voice uploaded as the photo slot', async () => {
    const r = await attachMedia(
      prismaMock as never,
      'u1',
      'photo',
      'reelo/doubles/u1/voice-x',
      deps(),
    );
    expect(r).toMatchObject({ ok: false, code: 'FORBIDDEN_MEDIA' });
  });

  it('deletes and refuses a file that fails the checks', async () => {
    const d = deps({
      inspectUpload: vi.fn(async () => ({ ok: false as const, problem: 'TOO_SHORT' as const })),
    });
    const r = await attachMedia(prismaMock as never, 'u1', 'voice', 'reelo/doubles/u1/voice-x', d);
    expect(r).toEqual({ ok: false, status: 422, code: 'TOO_SHORT' });
    expect(d.deleteMedia).toHaveBeenCalledWith('voice', ['reelo/doubles/u1/voice-x']);
    expect(prismaMock.double.upsert).not.toHaveBeenCalled();
  });

  it('stores the voice, resets to DRAFT and removes the old file', async () => {
    prismaMock.double.findUnique.mockResolvedValue({ ...full, status: 'SUBMITTED' } as never);
    const d = deps();
    const r = await attachMedia(prismaMock as never, 'u1', 'voice', 'reelo/doubles/u1/voice-b', d);
    expect(r).toEqual({ ok: true });
    expect(prismaMock.double.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          voiceId: 'reelo/doubles/u1/voice-b',
          voiceSeconds: 42,
          status: 'DRAFT',
          consentAt: null,
        }),
      }),
    );
    expect(d.deleteMedia).toHaveBeenCalledWith('voice', ['reelo/doubles/u1/voice-a']);
  });
});

describe('submitDouble', () => {
  it('needs consent', async () => {
    expect(
      await submitDouble(prismaMock as never, 'u1', { consent: false, ip: null }),
    ).toMatchObject({
      code: 'CONSENT_REQUIRED',
    });
  });

  it('needs photo, voice and selfie', async () => {
    prismaMock.double.findUnique.mockResolvedValue({ ...full, selfieId: null } as never);
    expect(
      await submitDouble(prismaMock as never, 'u1', { consent: true, ip: null }),
    ).toMatchObject({
      status: 409,
      code: 'DOUBLE_INCOMPLETE',
    });
  });

  it('needs an active pass', async () => {
    prismaMock.double.findUnique.mockResolvedValue(full as never);
    vi.mocked(getCreditSummary).mockResolvedValue({ plan: null } as never);
    expect(
      await submitDouble(prismaMock as never, 'u1', { consent: true, ip: null }),
    ).toMatchObject({
      status: 402,
      code: 'PLAN_REQUIRED',
    });
  });

  it('records consent and submits', async () => {
    prismaMock.double.findUnique.mockResolvedValue(full as never);
    vi.mocked(getCreditSummary).mockResolvedValue({ plan: { planId: 'pro' } } as never);
    expect(await submitDouble(prismaMock as never, 'u1', { consent: true, ip: '1.2.3.4' })).toEqual(
      {
        ok: true,
      },
    );
    expect(prismaMock.double.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'SUBMITTED',
          consentIp: '1.2.3.4',
          consentText: expect.stringContaining('mon visage et ma voix'),
        }),
      }),
    );
  });
});

describe('getDouble', () => {
  it('NONE when there is no double', async () => {
    prismaMock.double.findUnique.mockResolvedValue(null);
    expect((await getDouble(prismaMock as never, 'u1', deps())).status).toBe('NONE');
  });

  it('returns signed URLs, never raw ids', async () => {
    prismaMock.double.findUnique.mockResolvedValue(full as never);
    const v = await getDouble(prismaMock as never, 'u1', deps());
    expect(v.photoUrl).toBe('https://signed/reelo/doubles/u1/photo-a');
    expect(v.has).toEqual({ photo: true, voice: true, selfie: true });
    expect(JSON.stringify(v)).not.toContain('selfie-a');
  });
});

describe('deleteDouble', () => {
  it('erases every file, then the row', async () => {
    prismaMock.double.findUnique.mockResolvedValue(full as never);
    const d = deps();
    expect(await deleteDouble(prismaMock as never, 'u1', d)).toEqual({ ok: true });
    expect(d.deleteMedia).toHaveBeenCalledTimes(3);
    expect(prismaMock.double.delete).toHaveBeenCalledWith({ where: { userId: 'u1' } });
  });

  it('keeps the row when Cloudinary refuses (never a fake "deleted")', async () => {
    prismaMock.double.findUnique.mockResolvedValue(full as never);
    const d = deps({ deleteMedia: vi.fn(async () => false) });
    expect(await deleteDouble(prismaMock as never, 'u1', d)).toMatchObject({
      code: 'DELETE_FAILED',
    });
    expect(prismaMock.double.delete).not.toHaveBeenCalled();
  });
});
