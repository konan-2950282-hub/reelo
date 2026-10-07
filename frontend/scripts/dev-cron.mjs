// Dev-only stand-in for Vercel Cron: drains the outbox and the email queue
// every few seconds so verification codes actually leave during `pnpm dev`,
// and runs the Chariow payment catch-up every minute.
// Usage (second terminal): pnpm dev:cron
const BASE = process.env.SMOKE_BASE_URL || 'http://localhost:3000';
const SECRET = process.env.CRON_SECRET;
const ROUTES = ['/api/cron/outbox-drain', '/api/cron/email-queue-drain', '/api/cron/video-jobs'];
const EVERY_MS = 5000;
// Chariow payment catch-up + expiry (every 5 min in prod).
const SLOW_ROUTES = ['/api/cron/order-expiration'];
const SLOW_EVERY_MS = 60_000;

if (!SECRET) {
  console.error('CRON_SECRET manquant dans frontend/.env');
  process.exit(1);
}

async function tick(routes = ROUTES) {
  for (const path of routes) {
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
console.log(`dev-cron: ${SLOW_ROUTES.join(' + ')} toutes les ${SLOW_EVERY_MS / 1000} s`);
await tick();
setInterval(() => void tick(), EVERY_MS);
setInterval(() => void tick(SLOW_ROUTES), SLOW_EVERY_MS);
