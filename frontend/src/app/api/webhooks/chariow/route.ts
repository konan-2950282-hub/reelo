// POST /api/webhooks/chariow?secret=… — Chariow « Pulse » webhook.
//
// Chariow doesn't sign webhooks, so the secret travels in the URL and is
// compared in constant time. The body is NEVER trusted to credit anything:
// we only pull ids out of it, then reconcile (GET /sales/{id} + anti-fraud +
// idempotent credit). Unknown events still get 200 to avoid retry storms.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/server/prisma';
import { createLogger } from '@/lib/server/logger';
import { chariowConfig, extractWebhookIds } from '@/lib/server/payments/chariow/client';
import { reconcileSale, reconcileUserOrders } from '@/lib/server/payments/chariow/reconcile';

const log = createLogger();

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const cfg = chariowConfig();
  if (!cfg?.webhookSecret) {
    return NextResponse.json({ error: 'WEBHOOK_NOT_CONFIGURED' }, { status: 503 });
  }
  const secret = req.nextUrl.searchParams.get('secret') ?? '';
  if (!sameSecret(secret, cfg.webhookSecret)) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  const raw = Buffer.from(await req.arrayBuffer()).toString('utf8');
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: true, ignored: 'not json' });
  }
  const { saleIds, userId } = extractWebhookIds(body);
  const event = (body as { event?: unknown; type?: unknown } | null) ?? {};
  log.info('[Chariow] webhook', { event: event.event ?? event.type, saleIds, userId });

  let matched = false;
  for (const id of saleIds) {
    if ((await reconcileSale(prisma, cfg, id)) !== null) matched = true;
  }
  if (!matched && userId) {
    const exists = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (exists) await reconcileUserOrders(prisma, cfg, userId);
  }
  return NextResponse.json({ ok: true });
}
