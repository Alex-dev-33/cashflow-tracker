'use client';

import { useMemo } from 'react';
import { usePrivacy } from '@/context/PrivacyContext';

interface AnimatedAmountTextProps {
  amount: number;
  sign?: 'auto' | 'plus' | 'minus' | 'none';
  className?: string;
  currencyClassName?: string;
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const numberFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 2,
});

interface Token {
  key: string;
  char: string;
  digit: number | null;
}

function tokenizeFormattedNumber(formatted: string): Token[] {
  const chars = Array.from(formatted);
  const totalDigits = chars.filter((c) => c >= '0' && c <= '9').length;

  let seenDigits = 0;
  let seenSeparators = 0;

  return chars.map((char) => {
    if (char >= '0' && char <= '9') {
      const placeFromRight = totalDigits - 1 - seenDigits;
      seenDigits += 1;
      return {
        key: `d-${placeFromRight}`,
        char,
        digit: Number(char),
      };
    }

    seenSeparators += 1;
    return {
      key: `s-${seenSeparators}-${char}`,
      char,
      digit: null,
    };
  });
}

export function AnimatedAmountText({
  amount,
  sign = 'auto',
  className = '',
  currencyClassName = '',
}: AnimatedAmountTextProps) {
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
  const tokens = useMemo(() => tokenizeFormattedNumber(formatted), [formatted]);

  return (
    <span
      aria-label={isPrivate ? 'Сумма скрыта' : `${prefix}${formatted} ₽`}
      className={`inline-flex items-end tabular-nums tracking-tight transition-[filter] duration-200 ${
        isPrivate ? 'blur-[6px] select-none' : 'blur-0'
      } ${className}`}
    >
      {prefix && (
        <span className="h-[1.08em] leading-[1.08em] inline-flex items-center">
          {prefix}
        </span>
      )}

      {tokens.map((token) =>
        token.digit !== null ? (
          <span
            key={token.key}
            aria-hidden="true"
            className="inline-block h-[1.08em] overflow-hidden leading-[1.08em]"
          >
            <span
              style={{
                transform: `translate3d(0, -${token.digit * 10}%, 0)`,
              }}
              className="flex flex-col transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform motion-reduce:transition-none"
            >
              {DIGITS.map((d) => (
                <span key={d} className="block h-[1.08em] leading-[1.08em]">
                  {d}
                </span>
              ))}
            </span>
          </span>
        ) : (
          <span
            key={token.key}
            aria-hidden="true"
            className="h-[1.08em] leading-[1.08em] inline-flex items-center"
          >
            {token.char}
          </span>
        )
      )}

      <span
        aria-hidden="true"
        className={`ml-0.5 text-[0.76em] leading-[1.08em] pb-[0.04em] font-medium opacity-55 ${currencyClassName}`}
      >
        ₽
      </span>
    </span>
  );
}