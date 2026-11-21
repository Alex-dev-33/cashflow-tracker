'use client';

import { useMemo } from 'react';
import { ReceiptText } from 'lucide-react';
import type { Transaction } from '@/types/database';
import { formatDayHeader, formatRub, toDateInputValue } from '@/lib/format';

interface HistoryListProps {
  transactions: Transaction[];
  onEditTransaction: (tx: Transaction) => void;
}

export function HistoryList({
  transactions,
  onEditTransaction,
}: HistoryListProps) {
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

  if (groupedTransactions.length === 0) {
    return (
      <div className="bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl p-8 text-center">
        <ReceiptText className="w-8 h-8 text-[#71717A]/50 mx-auto mb-2" />
        <p className="text-sm font-medium text-[#18181B]">Операций пока нет</p>
        <p className="text-xs text-[#71717A] mt-1">
          Нажмите на микрофон или кнопку «Ввести» внизу, чтобы записать первую операцию.
        </p>
      </div>
    );
  }

  return (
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
  );
}