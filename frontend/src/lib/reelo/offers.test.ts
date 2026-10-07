import { describe, it, expect } from 'vitest';
import { purchaseItem, rechargePrice, rechargeSaving } from './offers';

describe('recharge packs', () => {
  it('1 credit = 2 000, pack of 3 = 5 300 (promo)', () => {
    expect(rechargePrice(1)).toBe(2000);
    expect(rechargePrice(3)).toBe(5300);
    expect(rechargeSaving(1)).toBe(0);
    expect(rechargeSaving(3)).toBe(700);
  });
  it('checkout charges the pack price', () => {
    expect(purchaseItem('recharge-3')?.priceFcfa).toBe(5300);
  });
});
