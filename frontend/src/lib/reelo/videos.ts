'use client';

// Order a video, follow its progress, list and delete videos.
import { api, ApiError } from '@/lib/api';
import type { VideoModel } from './offers';

export interface VideoView {
  id: string;
  title: string;
  template: VideoModel;
  status: 'PROCESSING' | 'READY' | 'FAILED';
  step: 'voice' | 'face' | 'done' | 'failed';
  durationS: number | null;
  videoUrl: string | null;
  posterUrl: string | null;
  createdAt: string;
  refunded: boolean;
}

const MESSAGES: Record<string, string> = {
  VIDEO_NOT_CONFIGURED: 'La création de vidéos n’est pas encore disponible.',
  DOUBLE_REQUIRED: 'Crée d’abord ton double (photo + voix).',
  MODEL_NOT_IN_PLAN: 'Ce modèle n’est pas inclus dans ton offre.',
  SCRIPT_TOO_LONG: 'Ton texte est trop long pour ton offre.',
  TOO_LONG: 'Ton audio est trop long pour ton offre.',
  TOO_SHORT: 'Ton audio est trop court.',
  BAD_FORMAT: 'Ce fichier audio n’est pas pris en charge.',
  INSUFFICIENT_CREDITS: 'Tu n’as plus assez de crédits.',
  DELETE_FAILED: 'La suppression n’a pas abouti. Réessaie.',
};

/** Error with a French message and the server code (to branch on). */
export class VideoError extends Error {
  constructor(readonly code: string) {
    super(MESSAGES[code] ?? 'Une erreur est survenue. Réessaie.');
  }
}

const wrap = async <T>(p: Promise<T>): Promise<T> => {
  try {
    return await p;
  } catch (e) {
    throw new VideoError(e instanceof ApiError ? e.code : e instanceof Error ? e.message : '');
  }
};

export function orderVideo(
  body: { template: VideoModel; script: string } | { template: VideoModel; clipId: string },
): Promise<string> {
  return wrap(api<{ id: string }>('/api/videos', { method: 'POST', body }).then((r) => r.id));
}

export function fetchVideo(id: string): Promise<VideoView> {
  return api<VideoView>(`/api/videos/${encodeURIComponent(id)}`);
}

export function removeVideo(id: string): Promise<void> {
  return wrap(
    api(`/api/videos/${encodeURIComponent(id)}`, { method: 'DELETE' }).then(() => undefined),
  );
}
