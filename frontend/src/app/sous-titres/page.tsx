import { Suspense } from 'react';
import { AppShell } from '@/components/reelo/AppShell';
import { Subtitles } from '@/components/reelo/Subtitles';

export default function SubtitlesPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Subtitles />
      </Suspense>
    </AppShell>
  );
}
