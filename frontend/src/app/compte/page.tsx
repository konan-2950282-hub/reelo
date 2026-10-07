import { Suspense } from 'react';
import { AppShell } from '@/components/reelo/AppShell';
import { Account } from '@/components/reelo/Account';

export default function AccountPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Account />
      </Suspense>
    </AppShell>
  );
}
