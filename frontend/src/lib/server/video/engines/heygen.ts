// HeyGen Avatar IV — animates a still photo so it lip-syncs an audio file.
// Shared by video generation and the free trial: keep it engine-only (no DB).
// API: POST /v3/videos (type "image"), GET /v3/videos/{id}. Auth: x-api-key.
//
// Test of 2026-10-08 (docs/superpowers/specs/2026-10-07-reelo-offres-design.md):
// asking for hand gestures (motion_prompt) makes HeyGen invent defects (a third
// hand…), so we only ask for head movement and a smile, with high expressiveness.
import 'server-only';

const API = 'https://api.heygen.com';
export const HEYGEN_MOTION =
  'Subtle natural head movements and a warm smile while speaking, looking at the camera.';

export function heygenConfigured(): boolean {
  return !!process.env.HEYGEN_API_KEY?.trim();
}

export class HeygenError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, idemKey?: string) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'x-api-key': process.env.HEYGEN_API_KEY?.trim() ?? '',
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(idemKey ? { 'Idempotency-Key': idemKey } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    data?: T;
    error?: { code?: string; message?: string };
  };
  if (!res.ok || !json.data) {
    throw new HeygenError(
      json.error?.message ?? `HeyGen ${res.status}`,
      res.status,
      json.error?.code ?? null,
    );
  }
  return json.data;
}

export interface StartInput {
  /** HTTPS URL of the face photo (a short-lived signed URL is fine). */
  imageUrl: string;
  /** HTTPS URL of the audio to lip-sync. */
  audioUrl: string;
  /** Our own id: makes retries idempotent on HeyGen's side. */
  idempotencyKey: string;
}

export async function startPhotoVideo(input: StartInput): Promise<{ jobId: string }> {
  const data = await call<{ video_id: string }>(
    'POST',
    '/v3/videos',
    {
      type: 'image',
      image: { type: 'url', url: input.imageUrl },
      audio_url: input.audioUrl,
      aspect_ratio: '9:16',
      fit: 'cover',
      expressiveness: 'high',
      motion_prompt: HEYGEN_MOTION,
    },
    input.idempotencyKey,
  );
  return { jobId: data.video_id };
}

export type JobState =
  | { state: 'running' }
  | { state: 'done'; videoUrl: string; seconds: number | null }
  | { state: 'failed'; reason: string };

export async function getPhotoVideo(jobId: string): Promise<JobState> {
  const d = await call<{
    status: 'pending' | 'processing' | 'completed' | 'failed' | string;
    video_url?: string | null;
    duration?: number | null;
    failure_code?: string | null;
    failure_message?: string | null;
  }>('GET', `/v3/videos/${encodeURIComponent(jobId)}`);
  if (d.status === 'completed' && d.video_url) {
    return { state: 'done', videoUrl: d.video_url, seconds: d.duration ?? null };
  }
  if (d.status === 'failed') {
    return { state: 'failed', reason: d.failure_message ?? d.failure_code ?? 'unknown' };
  }
  return { state: 'running' };
}
