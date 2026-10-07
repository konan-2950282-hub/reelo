import { Suspense } from 'react';
import { AppShell } from '@/components/reelo/AppShell';
import { Dashboard } from '@/components/reelo/Dashboard';

export default function DashboardPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Dashboard />
      </Suspense>
    </AppShell>
  );
}
