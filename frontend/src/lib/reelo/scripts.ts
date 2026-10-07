'use client';

// Ask Claude (via /api/scripts) for the words the double will say.
import { api, ApiError } from '@/lib/api';
import type { VideoModel } from './offers';

const MESSAGES: Record<string, string> = {
  PLAN_REQUIRED: 'Il faut une offre ou des crédits pour utiliser l’IA.',
  MODEL_NOT_IN_PLAN: 'Ce modèle n’est pas inclus dans ton offre.',
  TOO_MANY_SCRIPTS: 'Tu as demandé beaucoup de scripts. Réessaie dans un moment.',
  AI_BUSY: 'L’IA est très demandée. Réessaie dans quelques secondes.',
  AI_NOT_CONFIGURED: 'L’IA n’est pas encore disponible.',
  VALIDATION_FAILED: 'Décris ton sujet en quelques mots (500 caractères max).',
};

export async function writeScript(input: {
  model: VideoModel;
  topic: string;
  previous?: string[];
}): Promise<string> {
  try {
    const res = await api<{ script: string }>('/api/scripts', { method: 'POST', body: input });
    return res.script;
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.code === 'SCRIPT_REFUSED' && typeof e.body.reason === 'string') {
        throw new Error(e.body.reason);
      }
      throw new Error(MESSAGES[e.code] ?? 'L’IA n’a pas pu écrire ton script. Réessaie.');
    }
    throw new Error('L’IA n’a pas pu écrire ton script. Réessaie.');
  }
}
