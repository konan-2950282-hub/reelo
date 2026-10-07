import { Suspense } from 'react';
import { AppShell } from '@/components/reelo/AppShell';
import { Onboarding } from '@/components/reelo/Onboarding';

export default function DoublePage() {
  return (
    <AppShell hideNav>
      <Suspense fallback={null}>
        <Onboarding />
      </Suspense>
    </AppShell>
  );
}
