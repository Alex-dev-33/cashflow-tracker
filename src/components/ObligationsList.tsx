'use client';

import { useMemo } from 'react';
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

const MONTHS_PREPOSITIONAL_RU = [
  'январе',
  'феврале',
  'марте',
  'апреле',
  'мае',
  'июне',
  'июле',
  'августе',
  'сентябре',
  'октябре',
  'ноябре',
  'декабре',
] as const;

function getMonthPrepositional(monthYear: string): string {
  const monthIdx = Number(monthYear.split('-')[1]) - 1;
  return MONTHS_PREPOSITIONAL_RU[monthIdx] ?? formatMonthYearRu(monthYear);
}

function pluralizePayments(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'платежей';
  if (mod10 === 1) return 'платёж';
  if (mod10 >= 2 && mod10 <= 4) return 'платежа';
  return 'платежей';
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
  const { unpaidItems, paidItems, summary } = useMemo(() => {
    const unpaid: Obligation[] = [];
    const paid: Obligation[] = [];
    let totalAmount = 0;
    let paidAmount = 0;
    let unpaidAmount = 0;

    for (const ob of obligations) {
      const amt = Number(ob.amount) || 0;
      totalAmount += amt;
      if (ob.is_paid) {
        paid.push(ob);
        paidAmount += amt;
      } else {
        unpaid.push(ob);
        unpaidAmount += amt;
      }
    }

    const totalCount = obligations.length;
    const paidPct =
      totalAmount > 0
        ? Math.min(100, Math.round((paidAmount / totalAmount) * 100))
        : 0;

    return {
      unpaidItems: unpaid,
      paidItems: paid,
      summary: {
        totalAmount: Math.round(totalAmount * 100) / 100,
        paidAmount: Math.round(paidAmount * 100) / 100,
        unpaidAmount: Math.round(unpaidAmount * 100) / 100,
        paidCount: paid.length,
        unpaidCount: unpaid.length,
        totalCount,
        paidPct,
      },
    };
  }, [obligations]);

  const monthPrep = getMonthPrepositional(selectedMonth);

  const renderObligationRow = (ob: Obligation) => {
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
          ob.is_paid ? 'bg-[#FAF9F5]/75' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => onEditObligation(ob)}
          className="min-w-0 flex-1 flex items-center gap-3 text-left cursor-pointer"
        >
          <span
            className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center transition-opacity ${
              meta.bgClass
            } ${meta.textClass} ${ob.is_paid ? 'opacity-45' : ''}`}
          >
            <CategoryIcon className="w-[17px] h-[17px]" />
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
  };

  return (
    <div className="space-y-3.5">
      {/* Сводная карточка «К оплате» (крупный уровень радиуса 24px, без лишней тени) */}
      {obligations.length > 0 &&
        (summary.unpaidCount > 0 ? (
          <section className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-3xl p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.07em] text-[#71717A]">
                  Предстоит оплатить в {monthPrep}
                </span>
                <AmountText
                  amount={summary.unpaidAmount}
                  sign="none"
                  className="text-2xl font-semibold text-[#C2410C] block mt-1"
                />
              </div>

              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#F7EBE3] text-[#C2410C] text-[11px] font-semibold tabular-nums shrink-0">
                {summary.paidCount} из {summary.totalCount} оплачено
              </span>
            </div>

            <div className="mt-3.5">
              <div className="h-1.5 w-full rounded-full bg-[#F2EFE8] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#2E6F40] transition-all duration-300"
                  style={{ width: `${summary.paidPct}%` }}
                />
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#71717A]">
                <span>
                  Оплачено{' '}
                  <AmountText
                    amount={summary.paidAmount}
                    sign="none"
                    className="font-medium text-[#18181B]"
                  />
                </span>
                <span>
                  План{' '}
                  <AmountText
                    amount={summary.totalAmount}
                    sign="none"
                    className="font-medium text-[#18181B]"
                  />
                </span>
              </div>
            </div>
          </section>
        ) : (
          <section className="bg-[#E7F0E9]/85 border border-[#CDE0D2] rounded-3xl p-4 flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#FFFFFF]/85 text-[#2E6F40] flex items-center justify-center shrink-0">
              <Check className="w-5 h-5 stroke-[2.25]" />
            </span>

            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#1B4327]">
                Все обязательства оплачены
              </p>
              <p className="text-xs text-[#2E6F40]/90 mt-0.5">
                {summary.totalCount} {pluralizePayments(summary.totalCount)} в{' '}
                {monthPrep} на{' '}
                <AmountText
                  amount={summary.totalAmount}
                  sign="none"
                  className="font-semibold text-[#1B4327]"
                />
              </p>
            </div>
          </section>
        ))}

      <button
        type="button"
        onClick={onAddObligation}
        className="w-full py-2.5 px-4 rounded-xl bg-[#FFFFFF] border border-dashed border-[#C8C5BC] text-sm font-medium text-[#18181B] hover:border-[#18181B] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        Добавить обязательство на {formatMonthYearRu(selectedMonth).toLowerCase()}
      </button>

      {obligations.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl p-8 text-center">
          <div className="w-11 h-11 rounded-xl bg-[#F4F2EC] flex items-center justify-center mx-auto mb-3">
            <CalendarClock className="w-5 h-5 text-[#71717A]/70" />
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
        <div className="space-y-4">
          {/* Секция 1: К оплате (предстоящие) */}
          {unpaidItems.length > 0 && (
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#71717A] px-1 mb-2">
                К оплате · {unpaidItems.length}
              </h3>
              <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl divide-y divide-[#F2EFE8] overflow-hidden">
                {unpaidItems.map(renderObligationRow)}
              </div>
            </div>
          )}

          {/* Секция 2: Уже оплачено */}
          {paidItems.length > 0 && (
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#71717A] px-1 mb-2">
                Оплачено · {paidItems.length}
              </h3>
              <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl divide-y divide-[#F2EFE8] overflow-hidden">
                {paidItems.map(renderObligationRow)}
              </div>
            </div>
          )}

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
        </div>
      )}
    </div>
  );
}