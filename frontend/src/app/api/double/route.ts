// GET /api/double — the caller's double (status + short-lived media URLs).
// DELETE /api/double — erase photo, voice, selfie and the double itself.
export const runtime = 'nodejs';

import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { verifyCsrf } from '@/lib/server/auth';
import { requireAuth } from '@/lib/server/middleware';
import { prisma } from '@/lib/server/prisma';
import { makeRequestContext, withRequestContext } from '@/lib/server/observability/request-context';
import { deleteDouble, getDouble } from '@/lib/server/double/service';

export async function GET(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    const view = await getDouble(prisma, auth.user.sub);
    return NextResponse.json(view, { headers: { 'cache-control': 'no-store' } });
  });
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const ctx = makeRequestContext(req.headers);
  return withRequestContext(ctx, async () => {
    const csrfFail = verifyCsrf(req);
    if (csrfFail) return csrfFail;
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    const res = await deleteDouble(prisma, auth.user.sub);
    if (!res.ok) return NextResponse.json({ error: res.code }, { status: res.status });
    return NextResponse.json({ ok: true });
  });
}
