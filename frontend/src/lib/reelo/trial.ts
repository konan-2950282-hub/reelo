'use client';

// Browser side of the free trial: the photo goes to the double (private
// Cloudinary upload, see double.ts), the ~4 s voice clip to the trial, then
// the server starts the HeyGen render and the page polls GET /api/trial.
import { api, ApiError } from '@/lib/api';
import { uploadDoubleMedia } from './double';

export interface TrialView {
  status: 'NONE' | 'PENDING' | 'READY' | 'FAILED';
  videoUrl: string | null;
  sentence: string;
}

export const TRIAL_SENTENCE = 'Salut ! C’est moi, version Reelo !';
export const VOICE_MIN_S = 2;
export const VOICE_MAX_S = 8;

const MESSAGES: Record<string, string> = {
  STORAGE_NOT_CONFIGURED: 'L’essai n’est pas encore disponible. Réessaie bientôt.',
  TRIAL_UNAVAILABLE: 'L’essai n’est pas encore disponible. Réessaie bientôt.',
  TRIAL_USED: 'Tu as déjà fait ton essai gratuit.',
  TRIAL_DAILY_LIMIT: 'Les essais gratuits du jour sont tous partis. Reviens demain !',
  TRIAL_PROVIDER_ERROR: 'La fabrication n’a pas pu démarrer. Réessaie dans un instant.',
  PHOTO_REQUIRED: 'Il manque ta photo.',
  CONSENT_REQUIRED: 'Coche la case pour confirmer que c’est bien toi.',
  BAD_FORMAT: 'Ce fichier n’est pas pris en charge. Réessaie.',
  TOO_LARGE: 'Ce fichier est trop lourd.',
  TOO_SHORT: 'L’enregistrement est trop court. Lis toute la phrase.',
  TOO_LONG: 'L’enregistrement est trop long. Lis seulement la phrase.',
  NOT_FOUND: 'L’envoi a échoué. Vérifie ta connexion et réessaie.',
};

export function trialError(err: unknown): string {
  const code = err instanceof ApiError ? err.code : err instanceof Error ? err.message : '';
  return MESSAGES[code] ?? 'Une erreur est survenue. Réessaie.';
}

export function trialErrorCode(err: unknown): string | null {
  return err instanceof ApiError ? (err.code ?? null) : null;
}

export function getTrial(): Promise<TrialView> {
  return api<TrialView>('/api/trial');
}

const EXT: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
};

async function uploadVoice(blob: Blob): Promise<string> {
  const signed = await api<{ uploadUrl: string; fields: Record<string, string> }>(
    '/api/trial/upload',
    { method: 'POST' },
  );
  const form = new FormData();
  for (const [k, v] of Object.entries(signed.fields)) form.append(k, v);
  form.append('file', blob, `voice.${EXT[blob.type.split(';')[0] ?? ''] ?? 'webm'}`);
  let res: Response;
  try {
    res = await fetch(signed.uploadUrl, { method: 'POST', body: form });
  } catch {
    throw new Error('NOT_FOUND');
  }
  const json = (await res.json().catch(() => ({}))) as { public_id?: string };
  if (!res.ok || !json.public_id) throw new Error('NOT_FOUND');
  return json.public_id;
}

/** Send the photo + voice and start the render. */
export async function startTrial(photo: Blob, voice: Blob): Promise<TrialView> {
  await uploadDoubleMedia('photo', photo);
  const voicePublicId = await uploadVoice(voice);
  return api<TrialView>('/api/trial', {
    method: 'POST',
    body: { voicePublicId, consent: true },
  });
}
