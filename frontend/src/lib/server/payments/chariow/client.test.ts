import { describe, it, expect } from 'vitest';
import { extractWebhookIds, mapChariowStatus, resolveChariowPhone } from './client';

describe('mapChariowStatus', () => {
  it.each([
    ['settled', 'succeeded'],
    ['completed', 'succeeded'],
    ['paid', 'succeeded'],
    ['successful', 'succeeded'],
    ['unpaid', 'pending'],
    ['pending', 'pending'],
    ['failed', 'failed'],
    ['cancelled', 'abandoned'],
    ['abandoned', 'abandoned'],
    ['refunded', 'abandoned'],
    ['', 'pending'],
    ['something_new', 'pending'],
  ])('%s → %s', (raw, expected) => {
    expect(mapChariowStatus(raw)).toBe(expected);
  });
});

describe('resolveChariowPhone', () => {
  it('country + local, strips the national 0 (FR)', () => {
    expect(resolveChariowPhone({ phoneCountry: 'FR', phoneLocal: '0763627155' })).toEqual({
      number: '763627155',
      country_code: 'FR',
    });
  });
  it('Côte d’Ivoire 10-digit number', () => {
    expect(resolveChariowPhone({ phoneCountry: 'CI', phoneLocal: '07 07 12 34 56' })).toEqual({
      number: '0707123456',
      country_code: 'CI',
    });
  });
  it('E.164 alone', () => {
    expect(resolveChariowPhone({ phone: '+221771234567' })).toEqual({
      number: '771234567',
      country_code: 'SN',
    });
  });
  it('African dial-code fallback', () => {
    expect(resolveChariowPhone({ phone: '0022890000000' })?.country_code).toBe('TG');
  });
  it('rejects garbage', () => {
    expect(resolveChariowPhone({ phoneLocal: '12' })).toBeNull();
  });
});

describe('extractWebhookIds', () => {
  it('finds nested sale ids and metadata userId', () => {
    const r = extractWebhookIds({
      event: 'successful.sale',
      data: { id: 'sale_1', custom_metadata: { userId: 'u1' } },
      sale: { id: 'sale_2' },
    });
    expect(r.saleIds.sort()).toEqual(['sale_1', 'sale_2']);
    expect(r.userId).toBe('u1');
  });
  it('handles non-objects', () => {
    expect(extractWebhookIds(null)).toEqual({ saleIds: [], userId: null });
  });
});
