// Chariow — hosted checkout for African mobile money + card.
// Reelo sells its own passes/credits, so there is ONE platform account
// (env keys), not one per seller. See .claude/skills/chariow-integration.
//
// Golden rules (from the integration doc):
//   - Chariow charges the price of ITS product: no custom amount.
//   - "settled" = paid; "unpaid" contains "paid" → test it first.
//   - Never trust the webhook body: always re-read GET /sales/{id}.
//   - Phone = { national number, ISO2 country }, never raw E.164.
import 'server-only';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import type { PurchaseItemId } from '@/lib/reelo/offers';

const PRODUCT_ENV: Record<PurchaseItemId, string> = {
  mini: 'CHARIOW_PRODUCT_MINI',
  createur: 'CHARIOW_PRODUCT_CREATEUR',
  pro: 'CHARIOW_PRODUCT_PRO',
  'recharge-1': 'CHARIOW_PRODUCT_RECHARGE_1',
  'recharge-3': 'CHARIOW_PRODUCT_RECHARGE_3',
};

export interface ChariowConfig {
  apiUrl: string;
  apiKey: string;
  webhookSecret: string | null;
  products: Partial<Record<PurchaseItemId, string>>;
}

/** null when Chariow isn't configured (payments then answer 503). */
export function chariowConfig(): ChariowConfig | null {
  const apiKey = process.env.CHARIOW_API_KEY?.trim();
  if (!apiKey) return null;
  const products: Partial<Record<PurchaseItemId, string>> = {};
  for (const [item, env] of Object.entries(PRODUCT_ENV)) {
    const v = process.env[env]?.trim();
    if (v) products[item as PurchaseItemId] = v;
  }
  return {
    apiUrl: (process.env.CHARIOW_API_URL?.trim() || 'https://api.chariow.com/v1').replace(
      /\/$/,
      '',
    ),
    apiKey,
    webhookSecret: process.env.CHARIOW_WEBHOOK_SECRET?.trim() || null,
    products,
  };
}

export type SaleStatus = 'succeeded' | 'failed' | 'abandoned' | 'pending';

/** Order matters: "unpaid" must not match "paid". */
export function mapChariowStatus(raw: unknown): SaleStatus {
  const s = String(raw ?? '').toLowerCase();
  if (/unpaid|pending/.test(s)) return 'pending';
  if (/fail|error/.test(s)) return 'failed';
  if (/cancel|abandon|refund/.test(s)) return 'abandoned';
  if (/settle|complete|paid|success|succeed/.test(s)) return 'succeeded';
  return 'pending';
}

// Fallback for numbers typed without a country: African dial codes only.
const AFRICAN_DIAL: [string, string][] = [
  ['225', 'CI'],
  ['221', 'SN'],
  ['229', 'BJ'],
  ['228', 'TG'],
  ['226', 'BF'],
  ['223', 'ML'],
  ['227', 'NE'],
  ['224', 'GN'],
  ['237', 'CM'],
  ['241', 'GA'],
  ['242', 'CG'],
  ['243', 'CD'],
  ['235', 'TD'],
  ['236', 'CF'],
  ['222', 'MR'],
];

export interface PhoneInput {
  phone?: string | undefined; // E.164, e.g. "+2250707070707"
  phoneCountry?: string | undefined; // ISO2 from the country picker
  phoneLocal?: string | undefined; // national number as typed
}

/** → { number: national digits, country_code: ISO2 } or null if unusable. */
export function resolveChariowPhone(
  input: PhoneInput,
): { number: string; country_code: string } | null {
  const iso = input.phoneCountry?.trim().toUpperCase() || undefined;
  const tryParse = (raw: string | undefined, country?: string) => {
    if (!raw?.trim()) return null;
    const p = parsePhoneNumberFromString(raw.trim(), country as CountryCode | undefined);
    return p && p.isValid() && p.country
      ? { number: String(p.nationalNumber), country_code: p.country }
      : null;
  };
  // 1. country + local  2. E.164
  const parsed = tryParse(input.phoneLocal, iso) ?? tryParse(input.phone);
  if (parsed) return parsed;
  // 3. country + raw digits (no strict validation)
  const digits = (input.phoneLocal ?? '').replace(/\D/g, '');
  if (iso && /^[A-Z]{2}$/.test(iso) && digits.length >= 6) {
    return { number: digits, country_code: iso };
  }
  // 4. hard-coded African dial codes
  const intl = (input.phone ?? input.phoneLocal ?? '').replace(/\D/g, '').replace(/^00/, '');
  for (const [dial, country] of AFRICAN_DIAL) {
    if (intl.startsWith(dial) && intl.length - dial.length >= 6) {
      return { number: intl.slice(dial.length), country_code: country };
    }
  }
  return null;
}

export class ChariowError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
  ) {
    super(message);
  }
}

async function call(
  cfg: ChariowConfig,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<Record<string, unknown>> {
  const res = await fetch(`${cfg.apiUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = typeof json.message === 'string' ? json.message : `Chariow ${res.status}`;
    throw new ChariowError(msg, res.status, json);
  }
  // Responses are wrapped in { data: … }.
  const data = json.data;
  return data && typeof data === 'object' ? (data as Record<string, unknown>) : json;
}

type Money = { value: number; currency: string };
function readMoney(raw: unknown): Money | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const value = Number(o.value ?? o.amount);
  const currency = typeof o.currency === 'string' ? o.currency.toUpperCase() : '';
  return Number.isFinite(value) ? { value, currency } : null;
}

export interface CreatedCheckout {
  saleId: string;
  checkoutUrl: string;
  amount: Money;
}

export async function createCheckout(
  cfg: ChariowConfig,
  input: {
    productId: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: { number: string; country_code: string };
    redirectUrl: string;
    metadata: Record<string, string>;
  },
): Promise<CreatedCheckout> {
  const data = await call(cfg, 'POST', '/checkout', {
    product_id: input.productId,
    email: input.email,
    first_name: input.firstName,
    last_name: input.lastName,
    phone: input.phone,
    redirect_url: input.redirectUrl,
    custom_metadata: input.metadata,
  });
  const purchase = (data.purchase ?? {}) as Record<string, unknown>;
  const payment = (data.payment ?? {}) as Record<string, unknown>;
  const saleId = typeof purchase.id === 'string' ? purchase.id : null;
  const checkoutUrl = typeof payment.checkout_url === 'string' ? payment.checkout_url : null;
  const amount = readMoney(purchase.amount);
  // Never redirect on an incomplete answer.
  if (!saleId || !checkoutUrl || !amount) {
    throw new ChariowError('Incomplete checkout response', 502, data);
  }
  return { saleId, checkoutUrl, amount };
}

export interface Sale {
  status: SaleStatus;
  rawStatus: string;
  amount: Money | null;
  paidAt: Date | null;
}

export async function getSale(cfg: ChariowConfig, saleId: string): Promise<Sale> {
  const data = await call(cfg, 'GET', `/sales/${encodeURIComponent(saleId)}`);
  const sale = (data.sale && typeof data.sale === 'object' ? data.sale : data) as Record<
    string,
    unknown
  >;
  const rawStatus = String(sale.status ?? '');
  const dateRaw = sale.settled_at ?? sale.paid_at ?? sale.completed_at;
  const paidAt =
    typeof dateRaw === 'string' && !isNaN(Date.parse(dateRaw)) ? new Date(dateRaw) : null;
  return { status: mapChariowStatus(rawStatus), rawStatus, amount: readMoney(sale.amount), paidAt };
}

/** Every string that could be a sale id, wherever Chariow nests it. */
export function extractWebhookIds(body: unknown): { saleIds: string[]; userId: string | null } {
  const saleIds = new Set<string>();
  let userId: string | null = null;
  const walk = (v: unknown, key: string, depth: number) => {
    if (depth > 4 || !v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    for (const [k, val] of Object.entries(o)) {
      if (typeof val === 'string') {
        // Unknown ids are harmless: reconcileSale ignores sales we don't have.
        if (k === 'sale_id' || k === 'saleId' || (k === 'id' && /sale|purchase|data/.test(key)))
          saleIds.add(val);
        if (k === 'userId' && /metadata/i.test(key)) userId = val;
      } else walk(val, k, depth + 1);
    }
  };
  walk(body, '', 0);
  return { saleIds: [...saleIds], userId };
}
