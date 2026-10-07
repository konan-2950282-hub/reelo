'use client';

import { Suspense } from 'react';
import { useUser } from '@/contexts/AuthContext';
import { Admin } from '@/components/reelo/Admin';

export default function AdminPage() {
  const user = useUser('/');
  if (!user) return <div className="bg-cream min-h-screen" />;
  return (
    <Suspense fallback={null}>
      <Admin />
    </Suspense>
  );
}
