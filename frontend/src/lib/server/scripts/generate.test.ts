import { describe, it, expect, vi } from 'vitest';
import { buildPrompt, estimateSeconds, generateScript } from './generate';

const fake = (parsed: unknown, stop_reason = 'end_turn') => {
  const parse = vi.fn(async () => ({ parsed_output: parsed, stop_reason }));
  return { client: { beta: { messages: { parse } } } as never, parse };
};

describe('buildPrompt', () => {
  it('caps the length from the plan and fences the user topic', () => {
    const p = buildPrompt({ model: 'pub', topic: 'Sacs en wax', maxSeconds: 30 });
    expect(p).toContain('30 secondes, soit 70 mots au plus');
    expect(p).toContain('<sujet>\nSacs en wax\n</sujet>');
    expect(p).not.toContain('autre version');
  });

  it('asks for a new angle and passes the last 3 versions', () => {
    const p = buildPrompt({
      model: 'astuce',
      topic: 'Tresses',
      maxSeconds: 60,
      previous: ['v1', 'v2', 'v3', 'v4'],
    });
    expect(p).toContain('autre version');
    expect(p).not.toContain('>\nv1\n<');
    expect(p).toContain('>\nv4\n<');
  });
});

describe('generateScript', () => {
  it('returns the script with its estimated duration', async () => {
    const { client, parse } = fake({
      ok: true,
      script: ' Un deux trois quatre cinq six. ',
      reason: '',
    });
    const r = await generateScript({ model: 'pub', topic: 'x y z', maxSeconds: 30 }, client);
    expect(r).toEqual({ ok: true, script: 'Un deux trois quatre cinq six.', seconds: 2 });
    expect(parse).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'claude-opus-5-5',
        fallbacks: 'default',
        output_config: expect.objectContaining({ effort: 'low' }),
      }),
    );
  });

  it('passes on the French reason when the topic is forbidden', async () => {
    const { client } = fake({ ok: false, script: '', reason: 'Pas de politique sur Reelo.' });
    expect(
      await generateScript({ model: 'annonce', topic: 'élections', maxSeconds: 30 }, client),
    ).toEqual({
      ok: false,
      code: 'SCRIPT_REFUSED',
      reason: 'Pas de politique sur Reelo.',
    });
  });

  it('treats a safety refusal as refused, never as an empty script', async () => {
    const { client } = fake(null, 'refusal');
    expect(
      await generateScript({ model: 'pub', topic: 'x', maxSeconds: 30 }, client),
    ).toMatchObject({
      ok: false,
      code: 'SCRIPT_REFUSED',
    });
  });
});

describe('estimateSeconds', () => {
  it('≈ 2.6 words per second', () => {
    expect(estimateSeconds(Array(78).fill('mot').join(' '))).toBe(30);
  });
});
