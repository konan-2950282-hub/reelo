// ElevenLabs — clones the user's voice once (Instant Voice Cloning), then
// reads scripts with it. API: POST /v1/voices/add (multipart),
// POST /v1/text-to-speech/{voice_id}. Auth: xi-api-key.
import 'server-only';

const API = 'https://api.elevenlabs.io';
export const TTS_MODEL = 'eleven_multilingual_v2';

export function elevenlabsConfigured(): boolean {
  return !!process.env.ELEVENLABS_API_KEY?.trim();
}

export class ElevenLabsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const key = () => process.env.ELEVENLABS_API_KEY?.trim() ?? '';

async function fail(res: Response): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { detail?: { message?: string } | string };
  const msg = typeof body.detail === 'string' ? body.detail : body.detail?.message;
  throw new ElevenLabsError(msg ?? `ElevenLabs ${res.status}`, res.status);
}

/** Clone a voice from one recording; returns the ElevenLabs voice_id. */
export async function cloneVoice(name: string, sample: Blob, filename: string): Promise<string> {
  const form = new FormData();
  form.append('name', name);
  form.append('files', sample, filename);
  form.append('remove_background_noise', 'true');
  const res = await fetch(`${API}/v1/voices/add`, {
    method: 'POST',
    headers: { 'xi-api-key': key() },
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) return fail(res);
  const json = (await res.json()) as { voice_id?: string };
  if (!json.voice_id) throw new ElevenLabsError('No voice_id returned', 502);
  return json.voice_id;
}

/** Read `text` with the cloned voice; returns MP3 bytes. */
export async function speak(voiceId: string, text: string): Promise<Buffer> {
  const res = await fetch(
    `${API}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
    {
      method: 'POST',
      headers: { 'xi-api-key': key(), 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: TTS_MODEL, language_code: 'fr' }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  if (!res.ok) return fail(res);
  return Buffer.from(await res.arrayBuffer());
}
