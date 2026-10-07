'use client';

// Browser side of a Chariow payment: validate the phone, ask the server
// for a checkout, then leave for Chariow's hosted page. The result is read
// back on /paiement/retour (never from URL params alone).
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import { api, ApiError } from '@/lib/api';
import type { PurchaseItemId } from './offers';

export const PAY_COUNTRIES: { iso: CountryCode; dial: string; name: string }[] = [
  { iso: 'CI', dial: '225', name: 'Côte d’Ivoire' },
  { iso: 'SN', dial: '221', name: 'Sénégal' },
  { iso: 'BJ', dial: '229', name: 'Bénin' },
  { iso: 'TG', dial: '228', name: 'Togo' },
  { iso: 'BF', dial: '226', name: 'Burkina Faso' },
  { iso: 'ML', dial: '223', name: 'Mali' },
  { iso: 'NE', dial: '227', name: 'Niger' },
  { iso: 'GN', dial: '224', name: 'Guinée' },
  { iso: 'CM', dial: '237', name: 'Cameroun' },
  { iso: 'GA', dial: '241', name: 'Gabon' },
  { iso: 'CG', dial: '242', name: 'Congo' },
  { iso: 'CD', dial: '243', name: 'RD Congo' },
  { iso: 'FR', dial: '33', name: 'France' },
];

export interface Payer {
  country: CountryCode;
  local: string;
  firstName: string;
  lastName: string;
}

const PAYER_KEY = 'reelo-payer';
const FROM_KEY = 'reelo-pay-from';

/** Where the user started paying from — picks the return page's next step. */
export type PayFrom = 'double' | 'compte' | 'studio';

export function loadPayer(): Payer {
  const empty: Payer = { country: 'CI', local: '', firstName: '', lastName: '' };
  try {
    const raw = localStorage.getItem(PAYER_KEY);
    return raw ? { ...empty, ...(JSON.parse(raw) as Partial<Payer>) } : empty;
  } catch {
    return empty;
  }
}

export function loadPayFrom(): PayFrom | null {
  try {
    const v = sessionStorage.getItem(FROM_KEY);
    return v === 'double' || v === 'compte' || v === 'studio' ? v : null;
  } catch {
    return null;
  }
}

/** null when the number is fine, else a French error message. */
export function phoneProblem(p: Payer): string | null {
  const parsed = parsePhoneNumberFromString(p.local, p.country);
  return parsed?.isValid() ? null : 'Ce numéro ne semble pas valide.';
}

export function payerReady(p: Payer): boolean {
  return !!p.firstName.trim() && !!p.lastName.trim() && !phoneProblem(p);
}

const MESSAGES: Record<string, string> = {
  INVALID_PHONE: 'Ce numéro ne semble pas valide.',
  PAYMENTS_NOT_CONFIGURED: 'Le paiement n’est pas encore disponible. Réessaie plus tard.',
  PAYMENT_PROVIDER_ERROR: 'Le service de paiement ne répond pas. Réessaie dans un instant.',
  VALIDATION_FAILED: 'Vérifie ton nom et ton numéro.',
};

/** Starts the checkout and navigates away. Throws a French message on failure. */
export async function startPayment(item: PurchaseItemId, p: Payer, from: PayFrom): Promise<void> {
  const parsed = parsePhoneNumberFromString(p.local, p.country);
  if (!parsed?.isValid()) throw new Error(MESSAGES.INVALID_PHONE);
  try {
    localStorage.setItem(PAYER_KEY, JSON.stringify(p));
    sessionStorage.setItem(FROM_KEY, from);
  } catch {
    // storage blocked (private mode): only a convenience, carry on
  }
  try {
    const res = await api<{ orderId: string; checkoutUrl: string }>('/api/payments/checkout', {
      method: 'POST',
      body: {
        item,
        phone: parsed.number,
        phoneCountry: p.country,
        phoneLocal: String(parsed.nationalNumber),
        firstName: p.firstName.trim(),
        lastName: p.lastName.trim(),
      },
    });
    window.location.assign(res.checkoutUrl);
  } catch (err) {
    const code = err instanceof ApiError ? err.code : undefined;
    throw new Error((code && MESSAGES[code]) || 'Le paiement n’a pas pu démarrer. Réessaie.');
  }
}
