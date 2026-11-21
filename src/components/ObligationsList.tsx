'use client';

import {
  Plus,
  Check,
  Loader2,
  CalendarClock,
  ArrowRight,
} from 'lucide-react';
import type { Obligation } from '@/types/database';
import { formatMonthYearRu, formatRub } from '@/lib/format';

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
        <div className="bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl p-8 text-center">
          <CalendarClock className="w-8 h-8 text-[#71717A]/50 mx-auto mb-2" />
          <p className="text-sm font-medium text-[#18181B]">
            Обязательств на этот месяц нет
          </p>
          <p className="text-xs text-[#71717A] mt-1">
            Добавьте регулярные платежи, чтобы метрика «Свободно» учитывала их заранее.
          </p>
        </div>
      ) : (
        <>
          <div className="bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl divide-y divide-[#E6E4DD] overflow-hidden shadow-xs">
            {obligations.map((ob) => {
              const isPayingThis = payingId === ob.id;
              return (
                <div
                  key={ob.id}
                  className={`px-4 py-3 flex items-center justify-between gap-3 ${
                    ob.is_paid ? 'bg-[#F7F6F2]/50' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onEditObligation(ob)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div
                      className={`text-sm font-medium truncate ${
                        ob.is_paid
                          ? 'text-[#71717A] line-through'
                          : 'text-[#18181B]'
                      }`}
                    >
                      {ob.title}
                    </div>
                    <div className="text-xs text-[#71717A] mt-0.5 flex items-center gap-1.5">
                      <span>до {ob.due_day}-го</span>
                      <span>•</span>
                      <span className="truncate">{ob.category}</span>
                    </div>
                  </button>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className={`font-mono text-sm font-semibold ${
                        ob.is_paid ? 'text-[#71717A]' : 'text-[#C2410C]'
                      }`}
                    >
                      {formatRub(Number(ob.amount))}
                    </span>

                    {ob.is_paid ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#2E6F40]/10 text-[#2E6F40] text-xs font-medium">
                        <Check className="w-3.5 h-3.5" />
                        Оплачено
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(payingId)}
                        onClick={() => onPayObligation(ob)}
                        className="px-3 py-1.5 rounded-xl bg-[#18181B] text-[#FFFFFF] text-xs font-medium hover:bg-[#18181B]/90 disabled:opacity-50 transition-colors cursor-pointer flex items-center gap-1"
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