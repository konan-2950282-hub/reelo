// Dev-only stand-in for Vercel Cron: drains the outbox and the email queue
// every few seconds so verification codes actually leave during `pnpm dev`.
// Usage (second terminal): pnpm dev:cron
const BASE = process.env.SMOKE_BASE_URL || 'http://localhost:3000';
const SECRET = process.env.CRON_SECRET;
const ROUTES = ['/api/cron/outbox-drain', '/api/cron/email-queue-drain'];
const EVERY_MS = 5000;

if (!SECRET) {
  console.error('CRON_SECRET manquant dans frontend/.env');
  process.exit(1);
}

async function tick() {
  for (const path of ROUTES) {
    try {
      const res = await fetch(BASE + path, {
        method: 'POST',
        headers: { authorization: `Bearer ${SECRET}` },
      });
      if (!res.ok) console.warn(`${path} → ${res.status}`);
    } catch {
      // dev server not up yet — try again next tick
    }
  }
}

console.log(`dev-cron: ${ROUTES.join(' + ')} toutes les ${EVERY_MS / 1000} s`);
await tick();
setInterval(tick, EVERY_MS);
