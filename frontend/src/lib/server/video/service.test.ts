import { prismaMock } from '@/test-utils/prisma-mock';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/server/credits/service', () => ({
  getCreditSummary: vi.fn(),
  spendCredits: vi.fn(),
  refundCredits: vi.fn(async () => ({ refunded: 1 })),
}));
vi.mock('@/lib/server/double/media', () => ({}));
vi.mock('./engines/heygen', () => ({}));
vi.mock('./engines/elevenlabs', () => ({ TTS_MODEL: 'eleven_multilingual_v2' }));
vi.mock('./storage', () => ({}));
vi.mock('@/lib/server/usage', () => ({ recordUsage: vi.fn() }));

import { getCreditSummary, refundCredits, spendCredits } from '@/lib/server/credits/service';
import { advanceVideo, orderVideo, type VideoDeps } from './service';

const deps = (over: Partial<VideoDeps> = {}): VideoDeps => ({
  heygen: {
    heygenConfigured: () => true,
    startPhotoVideo: vi.fn(async () => ({ jobId: 'hg_1' })),
    getPhotoVideo: vi.fn(async () => ({ state: 'running' as const })),
  },
  eleven: {
    elevenlabsConfigured: () => true,
    cloneVoice: vi.fn(async () => 'el_voice'),
    speak: vi.fn(async () => Buffer.from('mp3')),
  },
  storage: {
    videoAssetId: (u: string, v: string, p: string) => `reelo/videos/${u}/${v}-${p}`,
    storeBuffer: vi.fn(async () => ({ format: 'mp3' })),
    storeFromUrl: vi.fn(async () => ({ format: 'mp4' })),
    signedVideoUrl: vi.fn((id: string, f: string) => `https://signed/${id}.${f}`),
    deleteVideoAssets: vi.fn(async () => true),
  },
  media: {
    mediaPrefix: (u: string, k: string) => `reelo/doubles/${u}/${k}-`,
    signedMediaUrl: vi.fn((_k: string, id: string, f: string) => `https://signed/${id}.${f}`),
    inspectUpload: vi.fn(async () => ({
      ok: true as const,
      format: 'webm',
      bytes: 10,
      seconds: 20,
    })),
    deleteMedia: vi.fn(async () => true),
  },
  fetchBlob: vi.fn(async () => new Blob(['x'])),
  storageConfigured: () => true,
  recordUsage: vi.fn(async () => undefined),
  ...over,
});

const double = {
  userId: 'u1',
  status: 'SUBMITTED',
  photoId: 'reelo/doubles/u1/photo-a',
  photoFormat: 'jpg',
  voiceId: 'reelo/doubles/u1/voice-a',
  voiceFormat: 'webm',
  voiceRef: null as string | null,
};
const summary = { plan: { id: 'createur' }, rules: { models: ['pub', 'astuce'], maxSeconds: 30 } };
const video = (over: Record<string, unknown> = {}) => ({
  id: 'v1',
  userId: 'u1',
  template: 'pub',
  script: 'Bonjour à tous',
  audioSource: 'CLONE',
  clipId: null,
  clipFormat: null,
  status: 'QUEUED',
  attempts: 0,
  audioId: null,
  audioFormat: null,
  avatarJobId: null,
  avatarAt: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.double.findUnique.mockResolvedValue(double as never);
  vi.mocked(getCreditSummary).mockResolvedValue(summary as never);
  vi.mocked(spendCredits).mockResolvedValue({ ok: true } as never);
  prismaMock.video.create.mockResolvedValue({ id: 'v1' } as never);
  prismaMock.video.updateMany.mockResolvedValue({ count: 1 });
});

describe('orderVideo', () => {
  it('spends 1 credit for a classic video', async () => {
    const r = await orderVideo(
      prismaMock as never,
      'u1',
      { template: 'pub', script: 'Salut tout le monde.' },
      deps(),
    );
    expect(r).toEqual({ ok: true, id: 'v1' });
    expect(spendCredits).toHaveBeenCalledWith(
      prismaMock,
      expect.objectContaining({ userId: 'u1', cost: 1, refType: 'video', refId: 'v1' }),
    );
  });

  it('503 before spending anything when an engine is not configured', async () => {
    const d = deps({ eleven: { ...deps().eleven, elevenlabsConfigured: () => false } });
    const r = await orderVideo(prismaMock as never, 'u1', { template: 'pub', script: 'Salut.' }, d);
    expect(r).toMatchObject({ status: 503, code: 'VIDEO_NOT_CONFIGURED' });
    expect(spendCredits).not.toHaveBeenCalled();
  });

  it('needs a double', async () => {
    prismaMock.double.findUnique.mockResolvedValue(null);
    expect(
      await orderVideo(prismaMock as never, 'u1', { template: 'pub', script: 'Salut.' }, deps()),
    ).toMatchObject({
      code: 'DOUBLE_REQUIRED',
    });
  });

  it('refuses a template outside the plan and a script too long for it', async () => {
    expect(
      await orderVideo(
        prismaMock as never,
        'u1',
        { template: 'temoignage', script: 'Salut.' },
        deps(),
      ),
    ).toMatchObject({
      code: 'MODEL_NOT_IN_PLAN',
    });
    const long = Array(120).fill('mot').join(' ');
    expect(
      await orderVideo(prismaMock as never, 'u1', { template: 'pub', script: long }, deps()),
    ).toMatchObject({
      code: 'SCRIPT_TOO_LONG',
    });
  });

  it('refuses an audio clip that belongs to someone else', async () => {
    const r = await orderVideo(
      prismaMock as never,
      'u1',
      { template: 'pub', clipId: 'reelo/doubles/u2/clip-x' },
      deps(),
    );
    expect(r).toMatchObject({ status: 403, code: 'FORBIDDEN_MEDIA' });
  });

  it('removes the order when credits run out', async () => {
    vi.mocked(spendCredits).mockResolvedValue({ ok: false, code: 'INSUFFICIENT_CREDITS' } as never);
    const r = await orderVideo(
      prismaMock as never,
      'u1',
      { template: 'pub', script: 'Salut.' },
      deps(),
    );
    expect(r).toMatchObject({ status: 402, code: 'INSUFFICIENT_CREDITS' });
    expect(prismaMock.video.delete).toHaveBeenCalledWith({ where: { id: 'v1' } });
  });
});

describe('advanceVideo', () => {
  it('QUEUED: clones the voice once, speaks the script, starts HeyGen idempotently', async () => {
    prismaMock.video.findUniqueOrThrow.mockResolvedValue(video() as never);
    const d = deps();
    await advanceVideo(prismaMock as never, 'v1', d);
    expect(d.eleven.cloneVoice).toHaveBeenCalledOnce();
    expect(prismaMock.double.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { voiceRef: 'el_voice' } }),
    );
    expect(d.eleven.speak).toHaveBeenCalledWith('el_voice', 'Bonjour à tous');
    expect(d.heygen.startPhotoVideo).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'v1' }),
    );
    expect(prismaMock.video.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'AVATAR', avatarJobId: 'hg_1' }),
      }),
    );
    expect(d.recordUsage).toHaveBeenCalledWith(
      prismaMock,
      expect.objectContaining({ provider: 'elevenlabs', units: 'Bonjour à tous'.length }),
    );
  });

  it('reuses an existing cloned voice', async () => {
    prismaMock.double.findUnique.mockResolvedValue({ ...double, voiceRef: 'el_old' } as never);
    prismaMock.video.findUniqueOrThrow.mockResolvedValue(video() as never);
    const d = deps();
    await advanceVideo(prismaMock as never, 'v1', d);
    expect(d.eleven.cloneVoice).not.toHaveBeenCalled();
    expect(d.eleven.speak).toHaveBeenCalledWith('el_old', 'Bonjour à tous');
  });

  it('does nothing when another worker holds the video', async () => {
    prismaMock.video.updateMany.mockResolvedValueOnce({ count: 0 });
    const d = deps();
    await advanceVideo(prismaMock as never, 'v1', d);
    expect(prismaMock.video.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(d.heygen.startPhotoVideo).not.toHaveBeenCalled();
  });

  it('AVATAR done: stores the video, marks READY, records HeyGen seconds', async () => {
    prismaMock.video.findUniqueOrThrow.mockResolvedValue(
      video({ status: 'AVATAR', avatarJobId: 'hg_1', avatarAt: new Date() }) as never,
    );
    const d = deps({
      heygen: {
        ...deps().heygen,
        getPhotoVideo: vi.fn(async () => ({
          state: 'done' as const,
          videoUrl: 'https://hg/v.mp4',
          seconds: 12,
        })),
      },
    });
    await advanceVideo(prismaMock as never, 'v1', d);
    expect(d.storage.storeFromUrl).toHaveBeenCalledWith(
      'reelo/videos/u1/v1-final',
      'https://hg/v.mp4',
    );
    expect(prismaMock.video.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'READY', durationS: 12 }),
      }),
    );
    expect(d.recordUsage).toHaveBeenCalledWith(
      prismaMock,
      expect.objectContaining({ provider: 'heygen', units: 12, costMicroUsd: 12 * 38_500 }),
    );
  });

  it('AVATAR failed: FAILED + credits refunded', async () => {
    prismaMock.video.findUniqueOrThrow.mockResolvedValue(
      video({ status: 'AVATAR', avatarJobId: 'hg_1', avatarAt: new Date() }) as never,
    );
    const d = deps({
      heygen: {
        ...deps().heygen,
        getPhotoVideo: vi.fn(async () => ({ state: 'failed' as const, reason: 'bad face' })),
      },
    });
    await advanceVideo(prismaMock as never, 'v1', d);
    expect(prismaMock.video.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
    expect(refundCredits).toHaveBeenCalledWith(prismaMock, {
      userId: 'u1',
      refType: 'video',
      refId: 'v1',
    });
  });

  it('counts errors and fails + refunds on the 3rd', async () => {
    const d = deps({
      heygen: {
        ...deps().heygen,
        startPhotoVideo: vi.fn(async () => Promise.reject(new Error('down'))),
      },
    });
    prismaMock.video.findUniqueOrThrow.mockResolvedValue(video({ attempts: 0 }) as never);
    await advanceVideo(prismaMock as never, 'v1', d);
    expect(prismaMock.video.update).toHaveBeenCalledWith({
      where: { id: 'v1' },
      data: { attempts: 1 },
    });
    expect(refundCredits).not.toHaveBeenCalled();

    prismaMock.video.findUniqueOrThrow.mockResolvedValue(video({ attempts: 2 }) as never);
    await advanceVideo(prismaMock as never, 'v1', d);
    expect(refundCredits).toHaveBeenCalledOnce();
  });
});
