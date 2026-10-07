'use client';

// Mobile bottom navigation for the signed-in app.
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type Tab = 'home' | 'videos' | 'subs' | 'account';

const ITEMS: { key: Tab; href: string; label: string; icon: React.ReactNode }[] = [
  {
    key: 'home',
    href: '/app',
    label: 'Accueil',
    icon: <span className="box-border h-[18px] w-5 rounded-[5px] border-[2.5px] border-current" />,
  },
  {
    key: 'videos',
    href: '/videos',
    label: 'Vidéos',
    icon: <span className="box-border h-5 w-[13px] rounded border-[2.5px] border-current" />,
  },
  {
    key: 'subs',
    href: '/sous-titres',
    label: 'Sous-titres',
    icon: (
      <span className="box-border h-[18px] rounded border-[2.5px] border-current px-[3px] text-[9px] leading-[13px] font-extrabold">
        CC
      </span>
    ),
  },
  {
    key: 'account',
    href: '/compte',
    label: 'Compte',
    icon: <span className="box-border h-5 w-5 rounded-full border-[2.5px] border-current" />,
  },
];

export function tabFromPath(path: string): Tab {
  if (path.startsWith('/videos')) return 'videos';
  if (path.startsWith('/sous-titres')) return 'subs';
  if (path.startsWith('/compte')) return 'account';
  return 'home';
}

function Item({ item, active }: { item: (typeof ITEMS)[number]; active: boolean }) {
  return (
    <Link
      href={item.href}
      className={`flex flex-col items-center gap-[5px] ${active ? 'text-brand' : 'text-muted-2'}`}
    >
      {item.icon}
      <span className="text-[11px] font-bold">{item.label}</span>
    </Link>
  );
}

export function TabBar() {
  const active = tabFromPath(usePathname() ?? '');
  const [a, b, c, d] = ITEMS as [
    (typeof ITEMS)[number],
    (typeof ITEMS)[number],
    (typeof ITEMS)[number],
    (typeof ITEMS)[number],
  ];
  return (
    <nav className="border-line fixed inset-x-0 bottom-0 z-30 grid h-[84px] grid-cols-5 items-start border-t bg-white px-1.5 pt-2.5 lg:hidden">
      <Item item={a} active={active === a.key} />
      <Item item={b} active={active === b.key} />
      <div className="flex justify-center">
        <Link
          href="/studio"
          aria-label="Nouvelle vidéo"
          className="bg-brand -mt-[26px] flex h-[58px] w-[58px] items-center justify-center rounded-full text-[34px] leading-none font-medium text-white shadow-[0_10px_20px_-8px_rgba(255,90,31,.7)]"
        >
          +
        </Link>
      </div>
      <Item item={c} active={active === c.key} />
      <Item item={d} active={active === d.key} />
    </nav>
  );
}
