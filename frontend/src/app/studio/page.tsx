import { Suspense } from 'react';
import { AppShell } from '@/components/reelo/AppShell';
import { Studio } from '@/components/reelo/Studio';

export default function StudioPage() {
  return (
    <AppShell hideNav>
      <Suspense fallback={null}>
        <Studio />
      </Suspense>
    </AppShell>
  );
}
