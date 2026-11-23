'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface AppHeaderProps {
  analyticsHref?: string;
  rightSlot?: ReactNode;
}

export function AppHeader({
  analyticsHref = '/analytics',
  rightSlot,
}: AppHeaderProps) {
  const pathname = usePathname();
  const isAnalytics = pathname?.startsWith('/analytics');

  return (
    <header className="flex items-center justify-between gap-3 pt-1">
      <nav
        aria-label="Основные разделы"
        className="inline-flex items-center p-1 rounded-2xl bg-[#EAE8E1]/90 border border-[#E2DFD6]/80"
      >
        <Link
          href="/"
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
            !isAnalytics
              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
              : 'text-[#71717A] hover:text-[#18181B]'
          }`}
        >
          Учёт
        </Link>
        <Link
          href={analyticsHref}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
            isAnalytics
              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
              : 'text-[#71717A] hover:text-[#18181B]'
          }`}
        >
          Аналитика
        </Link>
      </nav>

      {rightSlot ? (
        <div className="flex items-center gap-1.5 shrink-0">{rightSlot}</div>
      ) : null}
    </header>
  );
}