// The trial's voice clip: a ~4 s PRIVATE recording, uploaded straight from the
// browser to Cloudinary with a server-signed form (same model as the double's
// media, see double/media.ts), then re-checked server-side.
import 'server-only';
import { randomUUID } from 'node:crypto';
import { getCloudinary } from '@/lib/server/upload/cloudinary-client';
import type { MediaProblem, SignedUpload } from '@/lib/server/double/media';

const DELIVERY_TYPE = 'authenticated';
// With media_metadata, Cloudinary reports Chrome's audio-only webm as "mka".
const FORMATS = ['webm', 'mka', 'ogg', 'opus', 'mp3', 'm4a', 'mp4', 'aac', 'wav'];
const MAX_BYTES = 5 * 1024 * 1024;
// The sentence takes ~3–5 s; HeyGen bills every second, so cap it.
export const VOICE_MIN_S = 1.5;
export const VOICE_MAX_S = 10;

export function voicePrefix(userId: string): string {
  return `reelo/trials/${userId}/voice-`;
}

export function signVoiceUpload(userId: string): SignedUpload {
  const cld = getCloudinary();
  const { cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret } = cld.config();
  const params = {
    timestamp: String(Math.floor(Date.now() / 1000)),
    public_id: `${voicePrefix(userId)}${randomUUID()}`,
    type: DELIVERY_TYPE,
    allowed_formats: FORMATS.join(','),
  };
  const signature = cld.utils.api_sign_request(params, String(apiSecret));
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`,
    fields: { ...params, api_key: String(apiKey), signature },
  };
}

export type VoiceCheck =
  | { ok: true; format: string; seconds: number }
  | { ok: false; problem: MediaProblem };

export async function inspectVoice(publicId: string): Promise<VoiceCheck> {
  let res: { format?: string; bytes?: number; duration?: number };
  try {
    res = (await getCloudinary().api.resource(publicId, {
      resource_type: 'video',
      type: DELIVERY_TYPE,
      // Without it the Admin API omits `duration` (checked live 2026-10-08).
      media_metadata: true,
    })) as typeof res;
  } catch {
    return { ok: false, problem: 'NOT_FOUND' };
  }
  const format = String(res.format ?? '').toLowerCase();
  const seconds = typeof res.duration === 'number' ? res.duration : null;
  if (!FORMATS.includes(format) || seconds === null) return { ok: false, problem: 'BAD_FORMAT' };
  if (Number(res.bytes ?? 0) > MAX_BYTES) return { ok: false, problem: 'TOO_LARGE' };
  if (seconds < VOICE_MIN_S) return { ok: false, problem: 'TOO_SHORT' };
  if (seconds > VOICE_MAX_S) return { ok: false, problem: 'TOO_LONG' };
  return { ok: true, format, seconds };
}

/**
 * Signed delivery URLs the avatar engine fetches. Delivery (not the download
 * API) so Cloudinary converts on the fly: browser recordings (webm/ogg) → mp3,
 * HEIC photos → jpg. The signature makes them unguessable; nothing is public.
 */
export function engineVoiceUrl(publicId: string): string {
  return getCloudinary().url(publicId, {
    resource_type: 'video',
    type: DELIVERY_TYPE,
    format: 'mp3',
    sign_url: true,
    secure: true,
  });
}

export function enginePhotoUrl(publicId: string): string {
  return getCloudinary().url(publicId, {
    resource_type: 'image',
    type: DELIVERY_TYPE,
    format: 'jpg',
    sign_url: true,
    secure: true,
  });
}

export async function deleteVoice(publicId: string): Promise<boolean> {
  try {
    await getCloudinary().api.delete_resources([publicId], {
      resource_type: 'video',
      type: DELIVERY_TYPE,
      invalidate: true,
    });
    return true;
  } catch {
    return false;
  }
}
