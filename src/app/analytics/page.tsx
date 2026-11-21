'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Session } from '@supabase/supabase-js';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { AuthForm } from '@/components/AuthForm';
import { AnalyticsView } from '@/components/AnalyticsView';

function AnalyticsPageContent() {
  const searchParams = useSearchParams();
  const initialMonthParam = searchParams.get('month');

  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (isMounted) {
        setSession(data.session);
        setInitializing(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      if (isMounted) {
        setSession(currentSession);
        setInitializing(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (initializing) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-[#71717A] animate-spin" />
      </div>
    );
  }

  if (!session) {
    return <AuthForm />;
  }

  return <AnalyticsView initialMonthParam={initialMonthParam} />;
}

export default function AnalyticsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-[#71717A] animate-spin" />
        </div>
      }
    >
      <AnalyticsPageContent />
    </Suspense>
  );
}