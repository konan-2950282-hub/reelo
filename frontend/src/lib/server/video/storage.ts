// Private Cloudinary storage for generated media (the spoken audio sent to
// HeyGen, and the finished video). Same rules as the double: "authenticated"
// assets only, viewed through short-lived signed URLs.
import 'server-only';
import type { UploadApiResponse } from 'cloudinary';
import { getCloudinary } from '@/lib/server/upload/cloudinary-client';

const TYPE = 'authenticated';
const TTL_S = 3600;

export function videoAssetId(userId: string, videoId: string, part: 'voice' | 'final'): string {
  return `reelo/videos/${userId}/${videoId}-${part}`;
}

/** Cloudinary fetches the file itself (used for HeyGen's presigned, expiring URL). */
export async function storeFromUrl(publicId: string, url: string): Promise<{ format: string }> {
  const res = await getCloudinary().uploader.upload(url, {
    public_id: publicId,
    type: TYPE,
    resource_type: 'video',
    overwrite: true,
  });
  return { format: res.format };
}

export async function storeBuffer(publicId: string, body: Buffer): Promise<{ format: string }> {
  const res = await new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = getCloudinary().uploader.upload_stream(
      { public_id: publicId, type: TYPE, resource_type: 'video', overwrite: true },
      (err, r) => (err || !r ? reject(err ?? new Error('no response')) : resolve(r)),
    );
    stream.end(body);
  });
  return { format: res.format };
}

/** Short-lived URL; `format` may differ from the stored one ("jpg" = a frame of the video). */
export function signedVideoUrl(publicId: string, format: string, ttlS = TTL_S): string {
  return getCloudinary().utils.private_download_url(publicId, format, {
    resource_type: 'video',
    type: TYPE,
    expires_at: Math.floor(Date.now() / 1000) + ttlS,
  });
}

export async function deleteVideoAssets(publicIds: string[]): Promise<boolean> {
  if (publicIds.length === 0) return true;
  try {
    await getCloudinary().api.delete_resources(publicIds, {
      resource_type: 'video',
      type: TYPE,
      invalidate: true,
    });
    return true;
  } catch {
    return false;
  }
}
