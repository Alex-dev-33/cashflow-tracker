'use client';

import {
  Plus,
  Check,
  Loader2,
  CalendarClock,
  ArrowRight,
} from 'lucide-react';
import type { Obligation } from '@/types/database';
import { formatMonthYearRu, getCurrentMonthYear } from '@/lib/format';
import { getCategoryMeta } from '@/lib/categories';
import { AmountText } from '@/components/AmountText';

interface ObligationsListProps {
  selectedMonth: string;
  nextMonthLabel: string;
  canRollover: boolean;
  obligations: Obligation[];
  payingId: string | null;
  onAddObligation: () => void;
  onEditObligation: (ob: Obligation) => void;
  onPayObligation: (ob: Obligation) => void;
  onOpenRollover: () => void;
}

interface DueBadge {
  label: string;
  className: string;
}

function getObligationDueBadge(
  selectedMonth: string,
  dueDay: number,
  isPaid: boolean
): DueBadge | null {
  if (isPaid || selectedMonth !== getCurrentMonthYear()) {
    return null;
  }

  const now = new Date();
  const daysInMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0
  ).getDate();
  const effectiveDueDay = Math.min(Math.max(1, dueDay), daysInMonth);
  const diffDays = effectiveDueDay - now.getDate();

  if (diffDays < 0) {
    return {
      label: 'Просрочено',
      className: 'bg-[#DC2626]/10 text-[#DC2626] font-semibold',
    };
  }

  if (diffDays === 0) {
    return {
      label: 'Сегодня',
      className: 'bg-[#D97706]/15 text-[#B45309] font-semibold',
    };
  }

  if (diffDays <= 3) {
    return {
      label: `Через ${diffDays} дн.`,
      className: 'bg-[#D97706]/15 text-[#B45309] font-semibold',
    };
  }

  return {
    label: `до ${dueDay}-го`,
    className: 'bg-[#F4F2EC] text-[#71717A] font-medium',
  };
}

export function ObligationsList({
  selectedMonth,
  nextMonthLabel,
  canRollover,
  obligations,
  payingId,
  onAddObligation,
  onEditObligation,
  onPayObligation,
  onOpenRollover,
}: ObligationsListProps) {
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={onAddObligation}
        className="w-full py-2.5 px-4 rounded-2xl bg-[#FFFFFF] border border-dashed border-[#C8C5BC] text-sm font-medium text-[#18181B] hover:border-[#18181B] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        Добавить обязательство на {formatMonthYearRu(selectedMonth).toLowerCase()}
      </button>

      {obligations.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#EAE7DF] rounded-3xl p-8 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-[#F4F2EC] flex items-center justify-center mx-auto mb-3">
            <CalendarClock className="w-6 h-6 text-[#71717A]/70" />
          </div>
          <p className="text-sm font-semibold text-[#18181B]">
            Обязательств на этот месяц нет
          </p>
          <p className="text-xs text-[#71717A] mt-1 leading-relaxed">
            Добавьте регулярные платежи, чтобы метрика «Свободно» учитывала их
            заранее.
          </p>
        </div>
      ) : (
        <>
          <div className="bg-[#FFFFFF] border border-[#EAE7DF] rounded-3xl divide-y divide-[#F2EFE8] overflow-hidden shadow-xs">
            {obligations.map((ob) => {
              const isPayingThis = payingId === ob.id;
              const meta = getCategoryMeta(ob.category);
              const CategoryIcon = meta.icon;
              const dueBadge = getObligationDueBadge(
                selectedMonth,
                ob.due_day,
                ob.is_paid
              );

              return (
                <div
                  key={ob.id}
                  className={`px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                    ob.is_paid ? 'bg-[#FAF9F5]/80' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onEditObligation(ob)}
                    className="min-w-0 flex-1 flex items-center gap-3 text-left cursor-pointer"
                  >
                    <span
                      className={`w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center transition-opacity ${
                        meta.bgClass
                      } ${meta.textClass} ${ob.is_paid ? 'opacity-45' : ''}`}
                    >
                      <CategoryIcon className="w-[18px] h-[18px]" />
                    </span>

                    <div className="min-w-0">
                      <div
                        className={`text-[14px] font-medium truncate leading-snug ${
                          ob.is_paid
                            ? 'text-[#71717A] line-through'
                            : 'text-[#18181B]'
                        }`}
                      >
                        {ob.title}
                      </div>
                      <div className="text-xs text-[#71717A] mt-0.5 flex items-center gap-1.5 min-w-0">
                        {dueBadge ? (
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] leading-tight shrink-0 tabular-nums ${dueBadge.className}`}
                          >
                            {dueBadge.label}
                          </span>
                        ) : (
                          <span className="shrink-0">до {ob.due_day}-го</span>
                        )}
                        <span className="text-[#C8C5BC]">·</span>
                        <span className="truncate">{ob.category}</span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <AmountText
                      amount={Number(ob.amount)}
                      sign="none"
                      className={`text-[14px] font-semibold ${
                        ob.is_paid ? 'text-[#71717A]' : 'text-[#C2410C]'
                      }`}
                    />

                    {ob.is_paid ? (
                      <span
                        title="Оплачено"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#E7F0E9] text-[#2E6F40]"
                      >
                        <Check className="w-4 h-4 stroke-[2.25]" />
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(payingId)}
                        onClick={() => onPayObligation(ob)}
                        className="px-3 py-1.5 rounded-xl bg-[#18181B] text-[#FFFFFF] text-xs font-medium hover:bg-[#18181B]/90 active:scale-95 disabled:opacity-50 transition-all cursor-pointer flex items-center gap-1"
                      >
                        {isPayingThis ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          'Оплатить'
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {canRollover && (
            <button
              type="button"
              onClick={onOpenRollover}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-medium text-[#71717A] hover:text-[#18181B] hover:bg-[#EAE8E1]/60 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>Перенести на {nextMonthLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </>
      )}
    </div>
  );
}