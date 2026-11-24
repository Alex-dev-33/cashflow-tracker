'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonthYearRu, getCurrentMonthYear } from '@/lib/format';
import { BottomSheet } from '@/components/BottomSheet';

interface MonthPickerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  selectedMonth: string;
  monthsWithData: ReadonlySet<string>;
  onSelectMonth: (monthYear: string) => void;
}

const MONTH_NAMES_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const;

export function MonthPickerSheet({
  isOpen,
  onClose,
  selectedMonth,
  monthsWithData,
  onSelectMonth,
}: MonthPickerSheetProps) {
  const selectedYear = Number(selectedMonth.split('-')[0]) || new Date().getFullYear();
  const currentMonth = getCurrentMonthYear();

  const [yearOverride, setYearOverride] = useState<{
    base: string;
    year: number;
  } | null>(null);

  const displayYear =
    yearOverride && yearOverride.base === selectedMonth
      ? yearOverride.year
      : selectedYear;

  const handleClose = () => {
    setYearOverride(null);
    onClose();
  };

  const handleShiftYear = (delta: number) => {
    setYearOverride({
      base: selectedMonth,
      year: displayYear + delta,
    });
  };

  const handlePickMonth = (monthYear: string) => {
    setYearOverride(null);
    onSelectMonth(monthYear);
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={handleClose}
      title="Выбор месяца"
      closeLabel="Закрыть выбор месяца"
    >
      {/* Переключатель года */}
      <div className="flex items-center justify-between bg-[#F7F6F2] border border-[#EAE7DF] rounded-2xl px-2 py-1.5 mb-4">
        <button
          type="button"
          onClick={() => handleShiftYear(-1)}
          aria-label="Предыдущий год"
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[#71717A] hover:bg-[#FFFFFF] hover:text-[#18181B] active:scale-95 transition-all cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <span className="tabular-nums text-base font-semibold text-[#18181B] select-none">
          {displayYear}
        </span>

        <button
          type="button"
          onClick={() => handleShiftYear(1)}
          aria-label="Следующий год"
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[#71717A] hover:bg-[#FFFFFF] hover:text-[#18181B] active:scale-95 transition-all cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Сетка 3×4 из 12 месяцев */}
      <div className="grid grid-cols-3 gap-2">
        {MONTH_NAMES_RU.map((label, idx) => {
          const monthKey = `${displayYear}-${String(idx + 1).padStart(2, '0')}`;
          const isSelected = monthKey === selectedMonth;
          const isCurrent = monthKey === currentMonth;
          const hasData = monthsWithData.has(monthKey);

          return (
            <button
              key={monthKey}
              type="button"
              onClick={() => handlePickMonth(monthKey)}
              className={`relative py-3 px-2 rounded-2xl border text-[13px] font-medium transition-all active:scale-[0.98] flex flex-col items-center justify-center gap-1.5 cursor-pointer ${
                isSelected
                  ? 'bg-[#18181B] border-[#18181B] text-[#FAF9F6] shadow-xs'
                  : isCurrent
                    ? 'bg-[#E7F0E9]/60 border-[#2E6F40]/35 text-[#18181B] hover:border-[#2E6F40]/60'
                    : 'bg-[#F7F6F2] border-[#EAE7DF] text-[#18181B] hover:border-[#C8C5BC]'
              }`}
            >
              <span className="leading-none">{label}</span>
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full transition-opacity ${
                  hasData
                    ? isSelected
                      ? 'bg-[#6EE7B7] opacity-100'
                      : 'bg-[#2E6F40] opacity-100'
                    : 'opacity-0'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Подпись-легенда + быстрый возврат к текущему месяцу */}
      <div className="mt-4 flex items-center justify-between gap-2 text-xs text-[#71717A]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[#2E6F40]" />
          <span>Есть операции или обязательства</span>
        </span>

        {selectedMonth !== currentMonth && (
          <button
            type="button"
            onClick={() => handlePickMonth(currentMonth)}
            className="shrink-0 font-semibold text-[#18181B] hover:text-[#2E6F40] transition-colors cursor-pointer"
          >
            {formatMonthYearRu(currentMonth)}
          </button>
        )}
      </div>
    </BottomSheet>
  );
}