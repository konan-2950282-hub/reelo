import { Suspense } from 'react';
import { Trial } from '@/components/reelo/Trial';

export const metadata = { title: 'Essai gratuit · Reelo' };

// Public on purpose: the visitor signs up inline, right before the render.
export default function TrialPage() {
  return (
    <Suspense fallback={null}>
      <Trial />
    </Suspense>
  );
}
