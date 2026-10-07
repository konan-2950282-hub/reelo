'use client';

// Browser side of the double: private upload straight to Cloudinary with a
// server-signed form, then the server re-checks and attaches the file.
import { api, ApiError } from '@/lib/api';

export type DoubleMediaKind = 'photo' | 'voice' | 'selfie';

export interface DoubleView {
  status: 'NONE' | 'DRAFT' | 'SUBMITTED' | 'READY' | 'FAILED';
  has: Record<DoubleMediaKind, boolean>;
  photoUrl: string | null;
  voiceUrl: string | null;
  voiceSeconds: number | null;
  submittedAt: string | null;
  readyAt: string | null;
}

const MESSAGES: Record<string, string> = {
  STORAGE_NOT_CONFIGURED: 'L’envoi de fichiers n’est pas encore disponible.',
  BAD_FORMAT: 'Ce fichier n’est pas pris en charge. Réessaie avec un autre.',
  TOO_LARGE: 'Ce fichier est trop lourd.',
  TOO_SHORT: 'L’enregistrement est trop court.',
  TOO_LONG: 'L’enregistrement est trop long.',
  NOT_FOUND: 'L’envoi a échoué. Réessaie.',
  PLAN_REQUIRED: 'Il faut une offre active pour créer ton double.',
  DOUBLE_INCOMPLETE: 'Il manque ta photo, ta voix ou ton selfie.',
  CONSENT_REQUIRED: 'Coche la case pour confirmer que c’est bien toi.',
  DELETE_FAILED: 'La suppression n’a pas abouti. Réessaie dans un instant.',
};

/** French message for any error thrown by the helpers below. */
export function doubleError(err: unknown): string {
  const code = err instanceof ApiError ? err.code : err instanceof Error ? err.message : '';
  return MESSAGES[code] ?? 'Une erreur est survenue. Réessaie.';
}

const EXT: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
};

/** Upload one file privately (server-signed, straight to Cloudinary); returns its id. */
export async function uploadPrivate(kind: DoubleMediaKind | 'clip', file: Blob): Promise<string> {
  const signed = await api<{ uploadUrl: string; fields: Record<string, string> }>(
    '/api/double/upload',
    { method: 'POST', body: { kind } },
  );
  const form = new FormData();
  for (const [k, v] of Object.entries(signed.fields)) form.append(k, v);
  const name =
    file instanceof File ? file.name : `${kind}.${EXT[file.type.split(';')[0] ?? ''] ?? 'webm'}`;
  form.append('file', file, name);

  let res: Response;
  try {
    res = await fetch(signed.uploadUrl, { method: 'POST', body: form });
  } catch {
    throw new Error('NOT_FOUND');
  }
  const json = (await res.json().catch(() => ({}))) as {
    public_id?: string;
    error?: { message?: string };
  };
  if (!res.ok || !json.public_id) {
    // Cloudinary refuses formats outside allowed_formats with a 400.
    throw new Error(/format/i.test(json.error?.message ?? '') ? 'BAD_FORMAT' : 'NOT_FOUND');
  }
  return json.public_id;
}

/** Upload one file privately and attach it to the user's double. */
export async function uploadDoubleMedia(kind: DoubleMediaKind, file: Blob): Promise<void> {
  const publicId = await uploadPrivate(kind, file);
  await api('/api/double/media', { method: 'POST', body: { kind, publicId } });
}

export async function submitDouble(): Promise<void> {
  await api('/api/double/submit', { method: 'POST', body: { consent: true } });
}

export async function deleteDouble(): Promise<void> {
  await api('/api/double', { method: 'DELETE' });
}
