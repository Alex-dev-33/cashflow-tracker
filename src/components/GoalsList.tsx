'use client';

import { useMemo } from 'react';
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Check,
  PiggyBank,
  Plus,
} from 'lucide-react';
import type { Goal } from '@/types/database';
import { formatShortDateRu, toDateInputValue } from '@/lib/format';
import { AmountText } from '@/components/AmountText';

interface GoalsListProps {
  goals: Goal[];
  onAddGoal: () => void;
  onEditGoal: (goal: Goal) => void;
  onTransferGoal: (goal: Goal, mode: 'deposit' | 'withdraw') => void;
}

function pluralizeGoals(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'копилок';
  if (mod10 === 1) return 'копилка';
  if (mod10 >= 2 && mod10 <= 4) return 'копилки';
  return 'копилок';
}

export function GoalsList({
  goals,
  onAddGoal,
  onEditGoal,
  onTransferGoal,
}: GoalsListProps) {
  const { activeGoals, archivedGoals, totalSaved, totalTarget, overallPct } =
    useMemo(() => {
      const active: Goal[] = [];
      const archived: Goal[] = [];
      let savedSum = 0;
      let targetSum = 0;

      for (const goal of goals) {
        if (goal.is_archived) {
          archived.push(goal);
        } else {
          active.push(goal);
          savedSum += Number(goal.saved_amount) || 0;
          targetSum += Number(goal.target_amount) || 0;
        }
      }

      const pct =
        targetSum > 0
          ? Math.min(100, Math.round((savedSum / targetSum) * 100))
          : 0;

      return {
        activeGoals: active,
        archivedGoals: archived,
        totalSaved: Math.round(savedSum * 100) / 100,
        totalTarget: Math.round(targetSum * 100) / 100,
        overallPct: pct,
      };
    }, [goals]);

  const todayStr = toDateInputValue(new Date());

  return (
    <div className="space-y-3.5">
      {/* Сводная карточка накоплений (уровень радиуса 24px) */}
      {activeGoals.length > 0 && (
        <section className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-3xl p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.07em] text-[#71717A]">
                Отложено в цели
              </span>
              <AmountText
                amount={totalSaved}
                sign="none"
                className="text-2xl font-semibold text-[#2E6F40] block mt-1"
              />
            </div>

            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#E7F0E9] text-[#2E6F40] text-[11px] font-semibold tabular-nums shrink-0">
              {activeGoals.length} {pluralizeGoals(activeGoals.length)}
            </span>
          </div>

          <div className="mt-3.5">
            <div className="h-1.5 w-full rounded-full bg-[#F2EFE8] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#2E6F40] transition-all duration-300"
                style={{ width: `${overallPct}%` }}
              />
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#71717A]">
              <span>Не расходуется — резерв из «Свободно»</span>
              <span className="shrink-0">
                Цель{' '}
                <AmountText
                  amount={totalTarget}
                  sign="none"
                  className="font-medium text-[#18181B]"
                />
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Кнопка создания новой цели */}
      <button
        type="button"
        onClick={onAddGoal}
        className="w-full py-2.5 px-4 rounded-xl bg-[#FFFFFF] border border-dashed border-[#C8C5BC] text-sm font-medium text-[#18181B] hover:border-[#18181B] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        Новая цель
      </button>

      {/* Пустое состояние */}
      {activeGoals.length === 0 && archivedGoals.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl p-8 text-center">
          <div className="w-11 h-11 rounded-xl bg-[#E7F0E9] text-[#2E6F40] flex items-center justify-center mx-auto mb-3">
            <PiggyBank className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-[#18181B]">
            Целей пока нет
          </p>
          <p className="text-xs text-[#71717A] mt-1 leading-relaxed">
            Отложенные в копилку деньги вычитаются из «Свободно», но не портят
            статистику расходов в Аналитике.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Активные цели */}
          {activeGoals.length > 0 && (
            <div className="space-y-2.5">
              {activeGoals.map((goal) => {
                const saved = Number(goal.saved_amount) || 0;
                const target = Number(goal.target_amount) || 0;
                const pct =
                  target > 0
                    ? Math.min(100, Math.round((saved / target) * 100))
                    : 0;
                const isReached = target > 0 && saved >= target;
                const remaining = Math.max(
                  0,
                  Math.round((target - saved) * 100) / 100
                );
                const isOverdue =
                  Boolean(goal.deadline) &&
                  !isReached &&
                  (goal.deadline as string) < todayStr;

                return (
                  <div
                    key={goal.id}
                    className={`bg-[#FFFFFF] border rounded-2xl p-4 transition-colors ${
                      isReached ? 'border-[#CDE0D2]' : 'border-[#E8E5DC]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onEditGoal(goal)}
                      className="w-full text-left cursor-pointer group"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[15px] font-semibold text-[#18181B] truncate group-hover:text-[#2E6F40] transition-colors">
                              {goal.title}
                            </span>
                            {isReached && (
                              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#2E6F40] text-[#FFFFFF] shrink-0">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>

                          <div className="mt-0.5 flex items-center gap-2 text-xs text-[#71717A]">
                            {goal.deadline ? (
                              <span
                                className={`inline-flex items-center gap-1 ${
                                  isOverdue
                                    ? 'text-[#DC2626] font-medium'
                                    : ''
                                }`}
                              >
                                <Calendar className="w-3 h-3 shrink-0" />
                                <span>
                                  до {formatShortDateRu(goal.deadline)}
                                </span>
                              </span>
                            ) : (
                              <span>Без срока</span>
                            )}

                            {!isReached && remaining > 0 && (
                              <>
                                <span className="text-[#C8C5BC]">·</span>
                                <span className="truncate">
                                  осталось{' '}
                                  <AmountText
                                    amount={remaining}
                                    sign="none"
                                    className="font-medium text-[#18181B]"
                                  />
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <span
                          className={`tabular-nums text-xs font-semibold px-2 py-0.5 rounded-lg shrink-0 ${
                            isReached
                              ? 'bg-[#E7F0E9] text-[#2E6F40]'
                              : 'bg-[#F4F2EC] text-[#18181B]'
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>

                      <div className="mt-3">
                        <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
                          <AmountText
                            amount={saved}
                            sign="none"
                            className="text-[15px] font-semibold text-[#18181B]"
                          />
                          <span className="text-[#71717A]">
                            из{' '}
                            <AmountText
                              amount={target}
                              sign="none"
                              className="font-medium text-[#71717A]"
                            />
                          </span>
                        </div>

                        <div className="h-2 w-full rounded-full bg-[#F2EFE8] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#2E6F40] transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </button>

                    {/* Быстрые действия: Пополнить / Вернуть */}
                    <div className="mt-3.5 pt-3 border-t border-[#F2EFE8] grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onTransferGoal(goal, 'deposit')}
                        className="py-2 px-3 rounded-xl bg-[#18181B] text-[#FFFFFF] text-xs font-medium hover:bg-[#18181B]/90 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5 text-[#6EE7B7]" />
                        <span>Пополнить</span>
                      </button>

                      <button
                        type="button"
                        disabled={saved <= 0}
                        onClick={() => onTransferGoal(goal, 'withdraw')}
                        className="py-2 px-3 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-[#18181B] text-xs font-medium hover:border-[#18181B] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#71717A]" />
                        <span>Вернуть</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Архивные цели */}
          {archivedGoals.length > 0 && (
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#71717A] px-1 mb-2 flex items-center gap-1.5">
                <Archive className="w-3 h-3" />
                <span>В архиве · {archivedGoals.length}</span>
              </h3>

              <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl divide-y divide-[#F2EFE8] overflow-hidden">
                {archivedGoals.map((goal) => (
                  <button
                    key={goal.id}
                    type="button"
                    onClick={() => onEditGoal(goal)}
                    className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left bg-[#FAF9F5]/70 hover:bg-[#F4F2EC]/80 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#71717A] truncate">
                        {goal.title}
                      </div>
                      <div className="text-[11px] text-[#71717A]/80 mt-0.5">
                        Не резервирует «Свободно»
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <AmountText
                        amount={Number(goal.saved_amount)}
                        sign="none"
                        className="text-xs font-semibold text-[#71717A] block"
                      />
                      <span className="text-[10px] text-[#71717A]/75">
                        из{' '}
                        <AmountText
                          amount={Number(goal.target_amount)}
                          sign="none"
                        />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}