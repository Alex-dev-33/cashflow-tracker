'use client';

import { usePrivacy } from '@/context/PrivacyContext';

interface AmountTextProps {
  amount: number;
  sign?: 'auto' | 'plus' | 'minus' | 'none';
  className?: string;
  currencyClassName?: string;
}

const numberFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 2,
});

export function AmountText({
  amount,
  sign = 'auto',
  className = '',
  currencyClassName = '',
}: AmountTextProps) {
  const { isPrivate } = usePrivacy();
  const safeAmount = Number.isFinite(amount) ? amount : 0;

  let prefix = '';
  if (sign === 'plus' && safeAmount > 0) {
    prefix = '+';
  } else if (sign === 'minus' && safeAmount > 0) {
    prefix = '−';
  } else if (sign === 'auto' && safeAmount < 0) {
    prefix = '−';
  }

  const formatted = numberFormatter.format(Math.abs(safeAmount));

  return (
    <span
      aria-label={isPrivate ? 'Сумма скрыта' : undefined}
      className={`tabular-nums tracking-tight transition-[filter] duration-200 ${
        isPrivate ? 'blur-[6px] select-none' : 'blur-0'
      } ${className}`}
    >
      {prefix}
      {formatted}
      <span
        className={`ml-0.5 text-[0.76em] font-medium opacity-55 ${currencyClassName}`}
      >
        ₽
      </span>
    </span>
  );
}