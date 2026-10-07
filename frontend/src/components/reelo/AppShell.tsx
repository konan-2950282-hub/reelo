'use client';

// Signed-in layout: 260px sidebar on desktop (design 3.4), bottom TabBar on
// mobile (RTabBar). Redirects anonymous visitors to the Landing.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useUser } from '@/contexts/AuthContext';
import { Logo } from './Logo';
import { TabBar } from './TabBar';
import { useCredits } from '@/lib/reelo/useCredits';

const SIDE = [
  { href: '/app', label: 'Accueil' },
  { href: '/videos', label: 'Mes vidéos' },
  { href: '/studio', label: 'Studio' },
  { href: '/sous-titres', label: 'Sous-titres auto' },
  { href: '/compte', label: 'Mon compte' },
];

function Sidebar() {
  const path = usePathname() ?? '';
  const { plan, total, summary } = useCredits();
  const allotment = plan?.credits ?? 0;
  const pct = allotment ? Math.min(100, Math.round((total / allotment) * 100)) : 0;
  return (
    <aside className="border-line sticky top-0 hidden h-screen flex-col gap-7 border-r bg-white px-5 py-7 lg:flex">
      <Link href="/app" aria-label="Accueil">
        <Logo size={32} />
      </Link>
      <nav className="flex flex-col gap-1">
        {SIDE.map((s) => {
          const active = path === s.href || path.startsWith(`${s.href}/`);
          return (
            <Link
              key={s.href}
              href={s.href}
              className={`flex h-[46px] items-center rounded-xl px-3.5 text-[15px] font-bold ${
                active ? 'bg-peach text-brand-deep' : 'text-ink-soft hover:bg-cream'
              }`}
            >
              {s.label}
            </Link>
          );
        })}
      </nav>
      <Link
        href="/compte?onglet=credits"
        className="bg-cream mt-auto flex flex-col gap-2 rounded-[18px] p-4"
      >
        <div className="text-muted text-[13px] font-semibold">
          {plan ? `Offre ${plan.name}` : summary ? 'Aucune offre active' : '…'}
        </div>
        <div className="bg-line h-2 rounded-full">
          <div className="bg-brand h-full rounded-full" style={{ width: `${pct}%` }} />
        </div>
        <div className="text-[13px] font-bold">
          {plan ? `${total} crédits sur ${allotment}` : `${total} crédit${total > 1 ? 's' : ''}`}
        </div>
      </Link>
    </aside>
  );
}

export function AppShell({
  children,
  hideNav = false,
}: {
  children: React.ReactNode;
  /** Full-screen flows (Studio, Création du double) hide the navigation. */
  hideNav?: boolean;
}) {
  const user = useUser('/');
  if (!user) return <div className="bg-cream min-h-screen" />;

  if (hideNav) return <div className="bg-cream min-h-screen">{children}</div>;

  return (
    <div className="bg-cream min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      <Sidebar />
      <main className="min-w-0 pb-[100px] lg:pb-0">{children}</main>
      <TabBar />
    </div>
  );
}
