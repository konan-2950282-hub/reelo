// POST /api/double/submit — the user confirms it's their face and voice.
// Body: { consent: true }. Needs photo + voice + selfie and an active pass.
export const runtime = 'nodejs';

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { submitDouble } from '@/lib/server/double/service';

const Body = z.object({ consent: z.boolean() });

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'VALIDATION_FAILED' }, { status: 400 });
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const res = await submitDouble(prisma, auth.user.sub, { consent: parsed.data.consent, ip });
    if (!res.ok) return NextResponse.json({ error: res.code }, { status: res.status });
    return NextResponse.json({ ok: true });
  });
}
