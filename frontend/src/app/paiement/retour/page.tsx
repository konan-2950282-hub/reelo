import { Suspense } from 'react';
import { AppShell } from '@/components/reelo/AppShell';
import { PaymentReturn } from '@/components/reelo/Pay';

// Chariow sends the buyer back here (redirect_url) after paying.
export default function PaymentReturnPage() {
  return (
    <AppShell hideNav>
      <Suspense fallback={null}>
        <PaymentReturn />
      </Suspense>
    </AppShell>
  );
}
