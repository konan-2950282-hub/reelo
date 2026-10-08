// Cloudinary side of the double: PRIVATE ("authenticated") assets only.
//
// Faces and voices are sensitive, so nothing here returns a public URL:
//   - the browser uploads straight to Cloudinary with a server-signed form
//     (a phone selfie video can exceed Vercel's 4.5 MB request body limit);
//   - the server then re-reads the asset from Cloudinary's Admin API and
//     checks kind, format, size and duration itself (Cloudinary parsed the
//     bytes, so this replaces the upload route's magic-byte sniff);
//   - viewing goes through short-lived signed download URLs.
import 'server-only';
import { randomUUID } from 'node:crypto';
import { getCloudinary } from '@/lib/server/upload/cloudinary-client';

export type DoubleMediaKind = 'photo' | 'voice' | 'selfie';
/** `clip` = the user's own audio for one video ("Mon audio" in the Studio). */
export type MediaKind = DoubleMediaKind | 'clip';
type ResourceType = 'image' | 'video'; // Cloudinary files audio under "video"

interface KindRule {
  resourceType: ResourceType;
  formats: readonly string[];
  maxBytes: number;
  minSeconds?: number;
  maxSeconds?: number;
}

export const MEDIA_RULES: Record<MediaKind, KindRule> = {
  photo: {
    resourceType: 'image',
    formats: ['jpg', 'png', 'webp', 'heic', 'heif'],
    maxBytes: 15 * 1024 * 1024,
  },
  voice: {
    resourceType: 'video',
    // Chrome's audio-only webm is reported as "mka" once media_metadata is asked.
    formats: ['webm', 'mka', 'ogg', 'opus', 'mp3', 'm4a', 'mp4', 'aac', 'wav'],
    maxBytes: 20 * 1024 * 1024,
    // UI asks for 30–60 s; small tolerance for encoder rounding.
    minSeconds: 28,
    maxSeconds: 75,
  },
  selfie: {
    resourceType: 'video',
    formats: ['mp4', 'mov', 'webm', '3gp'],
    maxBytes: 80 * 1024 * 1024,
    minSeconds: 2,
    maxSeconds: 30,
  },
  clip: {
    resourceType: 'video',
    // Chrome's audio-only webm is reported as "mka" once media_metadata is asked.
    formats: ['webm', 'mka', 'ogg', 'opus', 'mp3', 'm4a', 'mp4', 'aac', 'wav'],
    maxBytes: 30 * 1024 * 1024,
    minSeconds: 2,
    // Longest plan is 90 s; the per-plan cap is checked when the video is ordered.
    maxSeconds: 95,
  },
};

const DELIVERY_TYPE = 'authenticated';
export const URL_TTL_S = 3600;

export function mediaPrefix(userId: string, kind: MediaKind): string {
  return `reelo/doubles/${userId}/${kind}-`;
}

export interface SignedUpload {
  uploadUrl: string;
  fields: Record<string, string>;
}

export function signUpload(userId: string, kind: MediaKind): SignedUpload {
  const cld = getCloudinary();
  const { cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret } = cld.config();
  const rule = MEDIA_RULES[kind];
  const params = {
    timestamp: String(Math.floor(Date.now() / 1000)),
    public_id: `${mediaPrefix(userId, kind)}${randomUUID()}`,
    type: DELIVERY_TYPE,
    allowed_formats: rule.formats.join(','),
  };
  const signature = cld.utils.api_sign_request(params, String(apiSecret));
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${rule.resourceType}/upload`,
    fields: { ...params, api_key: String(apiKey), signature },
  };
}

export type MediaProblem = 'NOT_FOUND' | 'BAD_FORMAT' | 'TOO_LARGE' | 'TOO_SHORT' | 'TOO_LONG';

export type InspectResult =
  | { ok: true; format: string; bytes: number; seconds: number | null }
  | { ok: false; problem: MediaProblem };

/** Re-read an uploaded asset from Cloudinary and check it against the rules. */
export async function inspectUpload(kind: MediaKind, publicId: string): Promise<InspectResult> {
  const cld = getCloudinary();
  const rule = MEDIA_RULES[kind];
  let res: { format?: string; bytes?: number; duration?: number };
  try {
    res = (await cld.api.resource(publicId, {
      resource_type: rule.resourceType,
      type: DELIVERY_TYPE,
      // Without this the Admin API omits `duration` (checked live 2026-10-08).
      media_metadata: true,
    })) as typeof res;
  } catch {
    return { ok: false, problem: 'NOT_FOUND' };
  }
  const format = String(res.format ?? '').toLowerCase();
  const bytes = Number(res.bytes ?? 0);
  const seconds = typeof res.duration === 'number' ? res.duration : null;
  if (!rule.formats.includes(format)) return { ok: false, problem: 'BAD_FORMAT' };
  if (bytes > rule.maxBytes) return { ok: false, problem: 'TOO_LARGE' };
  if (rule.minSeconds !== undefined) {
    if (seconds === null) return { ok: false, problem: 'BAD_FORMAT' };
    if (seconds < rule.minSeconds) return { ok: false, problem: 'TOO_SHORT' };
  }
  if (rule.maxSeconds !== undefined && seconds !== null && seconds > rule.maxSeconds) {
    return { ok: false, problem: 'TOO_LONG' };
  }
  return { ok: true, format, bytes, seconds };
}

/** Best-effort delete; returns false when Cloudinary refused. */
export async function deleteMedia(kind: MediaKind, publicIds: string[]): Promise<boolean> {
  if (publicIds.length === 0) return true;
  try {
    await getCloudinary().api.delete_resources(publicIds, {
      resource_type: MEDIA_RULES[kind].resourceType,
      type: DELIVERY_TYPE,
      invalidate: true,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Short-lived URL to view/listen to a private asset. HEIC photos come back as
 * JPEG and audio always as MP3 (Cloudinary converts on the fly, checked live):
 * browsers, HeyGen and ElevenLabs all read MP3, not Chrome's "mka".
 */
export function signedMediaUrl(kind: MediaKind, publicId: string, format: string): string {
  const out =
    kind === 'voice' || kind === 'clip'
      ? 'mp3'
      : kind === 'photo' && /^hei[cf]$/.test(format)
        ? 'jpg'
        : format;
  return getCloudinary().utils.private_download_url(publicId, out, {
    resource_type: MEDIA_RULES[kind].resourceType,
    type: DELIVERY_TYPE,
    expires_at: Math.floor(Date.now() / 1000) + URL_TTL_S,
  });
}
