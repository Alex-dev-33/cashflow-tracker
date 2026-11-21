'use client';

import { useMemo } from 'react';
import {
  Plus,
  Check,
  Loader2,
  CalendarClock,
  ReceiptText,
} from 'lucide-react';
import type { Obligation, Transaction } from '@/types/database';
import {
  formatDayHeader,
  formatMonthYearRu,
  formatRub,
  toDateInputValue,
} from '@/lib/format';

export type ActiveTab = 'history' | 'obligations';

interface DashboardListsProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  selectedMonth: string;
  loading: boolean;
  transactions: Transaction[];
  obligations: Obligation[];
  payingId: string | null;
  onEditTransaction: (tx: Transaction) => void;
  onAddObligation: () => void;
  onEditObligation: (ob: Obligation) => void;
  onPayObligation: (ob: Obligation) => void;
}

export function DashboardLists({
  activeTab,
  onTabChange,
  selectedMonth,
  loading,
  transactions,
  obligations,
  payingId,
  onEditTransaction,
  onAddObligation,
  onEditObligation,
  onPayObligation,
}: DashboardListsProps) {
  const groupedTransactions = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    for (const tx of transactions) {
      const dayKey = toDateInputValue(tx.created_at);
      const list = groups.get(dayKey);
      if (list) {
        list.push(tx);
      } else {
        groups.set(dayKey, [tx]);
      }
    }
    return Array.from(groups.entries());
  }, [transactions]);

  const unpaidCount = useMemo(
    () => obligations.filter((o) => !o.is_paid).length,
    [obligations]
  );

  return (
    <>
      {/* Переключатель вкладок */}
      <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EAE8E1] rounded-2xl mb-4">
        <button
          type="button"
          onClick={() => onTabChange('history')}
          className={`py-2 px-3 rounded-xl text-sm font-medium transition-all cursor-pointer ${
            activeTab === 'history'
              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
              : 'text-[#71717A] hover:text-[#18181B]'
          }`}
        >
          История
        </button>

        <button
          type="button"
          onClick={() => onTabChange('obligations')}
          className={`py-2 px-3 rounded-xl text-sm font-medium transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeTab === 'obligations'
              ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
              : 'text-[#71717A] hover:text-[#18181B]'
          }`}
        >
          <span>Обязательства</span>
          {unpaidCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[11px] font-mono font-semibold bg-[#C2410C]/15 text-[#C2410C]">
              {unpaidCount}
            </span>
          )}
        </button>
      </div>

      {/* Контент активной вкладки */}
      <main className="flex-1">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-5 h-5 text-[#71717A] animate-spin" />
          </div>
        ) : activeTab === 'history' ? (
          groupedTransactions.length === 0 ? (
            <div className="bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl p-8 text-center">
              <ReceiptText className="w-8 h-8 text-[#71717A]/50 mx-auto mb-2" />
              <p className="text-sm font-medium text-[#18181B]">
                Операций пока нет
              </p>
              <p className="text-xs text-[#71717A] mt-1">
                Нажмите на микрофон или кнопку «Ввести» внизу, чтобы записать первую операцию.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedTransactions.map(([dayKey, dayTransactions]) => (
                <div key={dayKey}>
                  <h3 className="text-xs font-medium uppercase tracking-wider text-[#71717A] px-1 mb-2">
                    {formatDayHeader(dayKey)}
                  </h3>

                  <div className="bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl divide-y divide-[#E6E4DD] overflow-hidden shadow-xs">
                    {dayTransactions.map((tx) => {
                      const isIncome = tx.type === 'income';
                      return (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F7F6F2]/70 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#18181B] truncate">
                              {tx.title}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-xs text-[#71717A] truncate">
                                {tx.category}
                              </span>
                              {tx.input_method === 'obligation' && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#F7F6F2] border border-[#E6E4DD] text-[#71717A]">
                                  обязательство
                                </span>
                              )}
                              {tx.input_method === 'voice' && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#F7F6F2] border border-[#E6E4DD] text-[#71717A]">
                                  голос
                                </span>
                              )}
                            </div>
                          </div>

                          <div
                            className={`font-mono text-sm font-semibold whitespace-nowrap ${
                              isIncome ? 'text-[#2E6F40]' : 'text-[#18181B]'
                            }`}
                          >
                            {isIncome
                              ? formatRub(Number(tx.amount), { showPlus: true })
                              : `−${formatRub(Number(tx.amount))}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={onAddObligation}
              className="w-full py-2.5 px-4 rounded-2xl bg-[#FFFFFF] border border-dashed border-[#C8C5BC] text-sm font-medium text-[#18181B] hover:border-[#18181B] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Добавить обязательство на{' '}
              {formatMonthYearRu(selectedMonth).toLowerCase()}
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
            )}
          </div>
        )}
      </main>
    </>
  );
}