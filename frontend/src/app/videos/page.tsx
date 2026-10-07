import { Suspense } from 'react';
import { AppShell } from '@/components/reelo/AppShell';
import { Videos } from '@/components/reelo/Videos';

export default function VideosPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Videos />
      </Suspense>
    </AppShell>
  );
}
