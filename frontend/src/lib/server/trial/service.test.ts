import { prismaMock } from '@/test-utils/prisma-mock';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./media', () => ({}));
vi.mock('@/lib/server/video/engines/heygen', () => ({}));
vi.mock('@/lib/server/double/service', () => ({ CONSENT_TEXT: 'consent' }));

import { getTrial, startTrial, trialDailyCap, type TrialDeps } from './service';

const NOW = new Date('2026-10-08T10:00:00Z');
const VOICE = 'reelo/trials/u1/voice-a';

const deps = (over: Partial<TrialDeps> = {}): TrialDeps => ({
  heygenConfigured: () => true,
  startPhotoVideo: vi.fn(async () => ({ jobId: 'hg-1' })),
  getPhotoVideo: vi.fn(async () => ({ state: 'running' as const })),
  inspectVoice: vi.fn(async () => ({ ok: true as const, format: 'webm', seconds: 4 })),
  deleteVoice: vi.fn(async () => true),
  voicePrefix: (userId) => `reelo/trials/${userId}/voice-`,
  engineVoiceUrl: (id) => `https://signed/${id}.mp3`,
  enginePhotoUrl: (id) => `https://signed/${id}.jpg`,
  now: () => NOW,
  ...over,
});

const input = { voicePublicId: VOICE, consent: true, ip: '1.2.3.4' };

/** Run interactive transactions against the same mock. */
function withTx(usedToday = 0) {
  prismaMock.$transaction.mockImplementation((async (fn: (tx: unknown) => unknown) => {
    prismaMock.trial.count.mockResolvedValue(usedToday);
    return fn(prismaMock);
  }) as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.TRIAL_DAILY_CAP;
  prismaMock.double.findUnique.mockResolvedValue({ photoId: 'reelo/doubles/u1/photo-a' } as never);
  prismaMock.trial.findUnique.mockResolvedValue(null);
  prismaMock.trial.upsert.mockResolvedValue({ id: 't1' } as never);
  withTx();
});

describe('startTrial', () => {
  it('needs consent', async () => {
    const r = await startTrial(prismaMock as never, 'u1', { ...input, consent: false }, deps());
    expect(r).toEqual({ ok: false, status: 400, code: 'CONSENT_REQUIRED' });
  });

  it('answers 503 when HeyGen is not configured', async () => {
    const r = await startTrial(
      prismaMock as never,
      'u1',
      input,
      deps({ heygenConfigured: () => false }),
    );
    expect(r).toMatchObject({ status: 503, code: 'TRIAL_UNAVAILABLE' });
  });

  it('allows only one trial per account', async () => {
    prismaMock.trial.findUnique.mockResolvedValue({ status: 'READY' } as never);
    const d = deps();
    const r = await startTrial(prismaMock as never, 'u1', input, d);
    expect(r).toEqual({ ok: false, status: 409, code: 'TRIAL_USED' });
    expect(d.startPhotoVideo).not.toHaveBeenCalled();
  });

  it('needs the double photo first', async () => {
    prismaMock.double.findUnique.mockResolvedValue(null);
    const r = await startTrial(prismaMock as never, 'u1', input, deps());
    expect(r).toMatchObject({ status: 409, code: 'PHOTO_REQUIRED' });
  });

  it('refuses a voice clip signed for another user', async () => {
    const d = deps();
    const r = await startTrial(
      prismaMock as never,
      'u1',
      { ...input, voicePublicId: 'reelo/trials/u2/voice-x' },
      d,
    );
    expect(r).toMatchObject({ status: 403, code: 'FORBIDDEN_MEDIA' });
    expect(d.inspectVoice).not.toHaveBeenCalled();
  });

  it('deletes and refuses a clip that fails the checks', async () => {
    const d = deps({
      inspectVoice: vi.fn(async () => ({ ok: false as const, problem: 'TOO_LONG' as const })),
    });
    const r = await startTrial(prismaMock as never, 'u1', input, d);
    expect(r).toMatchObject({ status: 422, code: 'TOO_LONG' });
    expect(d.deleteVoice).toHaveBeenCalledWith(VOICE);
  });

  it('stops at the daily cap without calling HeyGen', async () => {
    withTx(50);
    const d = deps();
    const r = await startTrial(prismaMock as never, 'u1', input, d);
    expect(r).toEqual({ ok: false, status: 429, code: 'TRIAL_DAILY_LIMIT' });
    expect(d.startPhotoVideo).not.toHaveBeenCalled();
    expect(d.deleteVoice).toHaveBeenCalledWith(VOICE);
  });

  it('counts only today’s non-failed trials, under an advisory lock', async () => {
    await startTrial(prismaMock as never, 'u1', input, deps());
    expect(prismaMock.$executeRaw).toHaveBeenCalled();
    expect(prismaMock.trial.count).toHaveBeenCalledWith({
      where: { createdAt: { gte: new Date('2026-10-08T00:00:00Z') }, status: { not: 'FAILED' } },
    });
  });

  it('starts the render with signed URLs and stores the job id', async () => {
    const d = deps();
    const r = await startTrial(prismaMock as never, 'u1', input, d);
    expect(r).toMatchObject({ ok: true, trial: { status: 'PENDING' } });
    expect(d.startPhotoVideo).toHaveBeenCalledWith({
      imageUrl: 'https://signed/reelo/doubles/u1/photo-a.jpg',
      audioUrl: `https://signed/${VOICE}.mp3`,
      idempotencyKey: `trial-t1-${NOW.getTime()}`,
    });
    expect(prismaMock.trial.update).toHaveBeenCalledWith({
      where: { id: 't1' },
      data: { providerJobId: 'hg-1', checkedAt: NOW },
    });
  });

  it('marks the trial FAILED (retryable) when HeyGen refuses', async () => {
    const d = deps({ startPhotoVideo: vi.fn(async () => Promise.reject(new Error('boom'))) });
    const r = await startTrial(prismaMock as never, 'u1', input, d);
    expect(r).toMatchObject({ status: 502, code: 'TRIAL_PROVIDER_ERROR' });
    expect(prismaMock.trial.update).toHaveBeenCalledWith({
      where: { id: 't1' },
      data: { status: 'FAILED', failureCode: 'PROVIDER_ERROR' },
    });
  });

  it('lets a FAILED trial be retried and drops its old clip', async () => {
    prismaMock.trial.findUnique.mockResolvedValue({
      status: 'FAILED',
      voiceId: 'reelo/trials/u1/voice-old',
    } as never);
    const d = deps();
    const r = await startTrial(prismaMock as never, 'u1', input, d);
    expect(r.ok).toBe(true);
    expect(d.deleteVoice).toHaveBeenCalledWith('reelo/trials/u1/voice-old');
  });
});

describe('getTrial', () => {
  const pending = {
    id: 't1',
    status: 'PENDING',
    providerJobId: 'hg-1',
    checkedAt: new Date(NOW.getTime() - 10_000),
  };

  it('is NONE before any trial', async () => {
    expect(await getTrial(prismaMock as never, 'u1', deps())).toMatchObject({ status: 'NONE' });
  });

  it('does not poll HeyGen more than every 5 s', async () => {
    prismaMock.trial.findUnique.mockResolvedValue({
      ...pending,
      checkedAt: new Date(NOW.getTime() - 1_000),
    } as never);
    const d = deps();
    expect(await getTrial(prismaMock as never, 'u1', d)).toMatchObject({ status: 'PENDING' });
    expect(d.getPhotoVideo).not.toHaveBeenCalled();
  });

  it('flips to READY once and records the cost', async () => {
    prismaMock.trial.findUnique.mockResolvedValue(pending as never);
    prismaMock.trial.updateMany.mockResolvedValue({ count: 1 });
    const d = deps({
      getPhotoVideo: vi.fn(async () => ({
        state: 'done' as const,
        videoUrl: 'https://hg/v.mp4',
        seconds: 4,
      })),
    });
    const v = await getTrial(prismaMock as never, 'u1', d);
    expect(v).toMatchObject({ status: 'READY', videoUrl: 'https://hg/v.mp4' });
    expect(prismaMock.providerUsage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        refType: 'trial',
        refId: 't1',
        provider: 'heygen',
        units: 4,
        costMicroUsd: 154_000,
      }),
    });
  });

  it('records the cost only once when two polls race', async () => {
    prismaMock.trial.findUnique.mockResolvedValue(pending as never);
    prismaMock.trial.updateMany.mockResolvedValue({ count: 0 });
    const d = deps({
      getPhotoVideo: vi.fn(async () => ({ state: 'done' as const, videoUrl: 'u', seconds: 4 })),
    });
    await getTrial(prismaMock as never, 'u1', d);
    expect(prismaMock.providerUsage.create).not.toHaveBeenCalled();
  });

  it('marks a failed render FAILED', async () => {
    prismaMock.trial.findUnique.mockResolvedValue(pending as never);
    const d = deps({
      getPhotoVideo: vi.fn(async () => ({ state: 'failed' as const, reason: 'rendering_failed' })),
    });
    expect(await getTrial(prismaMock as never, 'u1', d)).toMatchObject({ status: 'FAILED' });
    expect(prismaMock.trial.update).toHaveBeenCalledWith({
      where: { id: 't1' },
      data: { status: 'FAILED', failureCode: 'rendering_failed', checkedAt: NOW },
    });
  });

  it('hands out a fresh URL for a READY trial', async () => {
    prismaMock.trial.findUnique.mockResolvedValue({ ...pending, status: 'READY' } as never);
    const d = deps({
      getPhotoVideo: vi.fn(async () => ({ state: 'done' as const, videoUrl: 'fresh', seconds: 4 })),
    });
    expect(await getTrial(prismaMock as never, 'u1', d)).toMatchObject({
      status: 'READY',
      videoUrl: 'fresh',
    });
    expect(prismaMock.trial.updateMany).not.toHaveBeenCalled();
  });
});

describe('trialDailyCap', () => {
  it('defaults to 50 and reads TRIAL_DAILY_CAP', () => {
    expect(trialDailyCap()).toBe(50);
    process.env.TRIAL_DAILY_CAP = '10';
    expect(trialDailyCap()).toBe(10);
    process.env.TRIAL_DAILY_CAP = 'abc';
    expect(trialDailyCap()).toBe(50);
  });
});
