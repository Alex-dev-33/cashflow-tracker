'use client';

import { useEffect, useRef, useState } from 'react';
import { AmountText } from '@/components/AmountText';

interface AnimatedAmountTextProps {
  amount: number;
  sign?: 'auto' | 'plus' | 'minus' | 'none';
  className?: string;
  currencyClassName?: string;
  durationMs?: number;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function AnimatedAmountText({
  amount,
  sign = 'auto',
  className = '',
  currencyClassName = '',
  durationMs = 380,
}: AnimatedAmountTextProps) {
  const safeTarget = Number.isFinite(amount) ? amount : 0;
  const [displayAmount, setDisplayAmount] = useState<number>(safeTarget);
  const currentRef = useRef<number>(safeTarget);

  useEffect(() => {
    const startVal = currentRef.current;
    const targetVal = safeTarget;

    if (Math.abs(targetVal - startVal) < 0.005) {
      currentRef.current = targetVal;
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || durationMs <= 0) {
      const frame = requestAnimationFrame(() => {
        currentRef.current = targetVal;
        setDisplayAmount(targetVal);
      });
      return () => cancelAnimationFrame(frame);
    }

    const hasDecimals =
      !Number.isInteger(startVal) || !Number.isInteger(targetVal);

    let rafId = 0;
    let startTime: number | null = null;

    const tick = (now: number) => {
      if (startTime === null) {
        startTime = now;
      }

      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = easeOutCubic(progress);
      const raw = startVal + (targetVal - startVal) * eased;

      const nextVal =
        progress >= 1
          ? targetVal
          : hasDecimals
            ? Math.round(raw * 100) / 100
            : Math.round(raw);

      currentRef.current = nextVal;
      setDisplayAmount(nextVal);

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [safeTarget, durationMs]);

  return (
    <AmountText
      amount={displayAmount}
      sign={sign}
      className={className}
      currencyClassName={currencyClassName}
    />
  );
}