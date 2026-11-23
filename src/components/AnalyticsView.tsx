'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Category, Transaction } from '@/types/database';
import {
  formatMonthYearRu,
  getCurrentMonthYear,
  getMonthBoundsISO,
  shiftMonthYear,
  toDateInputValue,
} from '@/lib/format';
import { getCategoryMeta } from '@/lib/categories';
import {
  buildAnalyticsInsight,
  buildBurnRateSeries,
  buildCategoryComparison,
  calculateExpenseSplit,
  calculatePercentDelta,
  calculatePeriodSummary,
  collectAvailableMonths,
  isValidMonthYear,
} from '@/lib/analytics';
import { AppHeader } from '@/components/AppHeader';
import { AmountText } from '@/components/AmountText';
import { AnalyticsSkeleton } from '@/components/Skeletons';
import { BurnRateChart } from '@/components/BurnRateChart';

interface AnalyticsViewProps {
  initialMonthParam: string | null;
}

type DeltaUnit = 'rub' | 'pct';
type CategorySort = 'amount' | 'growth';

function formatShortDate(iso: string): string {
  const [, m, d] = toDateInputValue(iso).split('-');
  return `${d}.${m}`;
}

function formatSignedPercent(value: number | null): string {
  if (value === null) return 'новый';
  if (value === 0) return '0%';
  const formatted = Math.abs(value)
    .toFixed(1)
    .replace('.0', '');
  return value > 0 ? `+${formatted}%` : `−${formatted}%`;
}

export function AnalyticsView({ initialMonthParam }: AnalyticsViewProps) {
  const initialMonthA = isValidMonthYear(initialMonthParam)
    ? initialMonthParam
    : getCurrentMonthYear();

  const [monthA, setMonthA] = useState<string>(initialMonthA);
  const [monthB, setMonthB] = useState<string>(() =>
    shiftMonthYear(initialMonthA, -1)
  );
  const [availableMonths, setAvailableMonths] = useState<string[]>(() =>
    collectAvailableMonths(
      [],
      [],
      [initialMonthA, shiftMonthYear(initialMonthA, -1), getCurrentMonthYear()]
    )
  );

  const [txA, setTxA] = useState<Transaction[]>([]);
  const [txB, setTxB] = useState<Transaction[]>([]);
  const [loadedPairKey, setLoadedPairKey] = useState<string>('');
  const [errorState, setErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);

  const [deltaUnit, setDeltaUnit] = useState<DeltaUnit>('rub');
  const [categorySort, setCategorySort] = useState<CategorySort>('amount');
  const [expandedCategory, setExpandedCategory] = useState<Category | null>(
    null
  );

  const pairKey = `${monthA}__${monthB}`;
  const loading = loadedPairKey !== pairKey;
  const error = errorState?.key === pairKey ? errorState.message : null;

  // Загружаем список всех доступных месяцев из БД один раз
  useEffect(() => {
    let active = true;

    async function loadMonths() {
      const [txDatesRes, obMonthsRes] = await Promise.all([
        supabase.from('transactions').select('created_at'),
        supabase.from('obligations').select('month_year'),
      ]);

      if (!active) return;

      const txDates =
        (txDatesRes.data as Array<{ created_at: string }> | null) ?? [];
      const obMonths =
        (obMonthsRes.data as Array<{ month_year: string }> | null) ?? [];

      const months = collectAvailableMonths(txDates, obMonths, [
        initialMonthA,
        shiftMonthYear(initialMonthA, -1),
        getCurrentMonthYear(),
        shiftMonthYear(getCurrentMonthYear(), -1),
      ]);

      setAvailableMonths(months);
    }

    void loadMonths();
    return () => {
      active = false;
    };
  }, [initialMonthA]);

  // Загружаем операции обоих выбранных месяцев
  useEffect(() => {
    let active = true;

    async function loadComparison() {
      const boundsA = getMonthBoundsISO(monthA);
      const boundsB = getMonthBoundsISO(monthB);

      const [resA, resB] = await Promise.all([
        supabase
          .from('transactions')
          .select('*')
          .gte('created_at', boundsA.startISO)
          .lt('created_at', boundsA.endISO)
          .order('created_at', { ascending: false }),
        supabase
          .from('transactions')
          .select('*')
          .gte('created_at', boundsB.startISO)
          .lt('created_at', boundsB.endISO)
          .order('created_at', { ascending: false }),
      ]);

      if (!active) return;

      if (resA.error || resB.error) {
        console.error('Ошибка загрузки аналитики:', resA.error ?? resB.error);
        setErrorState({
          key: pairKey,
          message: 'Не удалось загрузить данные за выбранные месяцы.',
        });
        setLoadedPairKey(pairKey);
        return;
      }

      setErrorState(null);
      setTxA((resA.data as Transaction[]) ?? []);
      setTxB((resB.data as Transaction[]) ?? []);
      setLoadedPairKey(pairKey);
    }

    void loadComparison();
    return () => {
      active = false;
    };
  }, [monthA, monthB, pairKey]);

  // Блок 1: Сводная дельта
  const summaryA = useMemo(() => calculatePeriodSummary(txA), [txA]);
  const summaryB = useMemo(() => calculatePeriodSummary(txB), [txB]);

  const expenseDiffRub =
    Math.round((summaryA.expense - summaryB.expense) * 100) / 100;
  const expenseDiffPct = calculatePercentDelta(
    summaryA.expense,
    summaryB.expense
  );

  const incomeDiffRub =
    Math.round((summaryA.income - summaryB.income) * 100) / 100;
  const incomeDiffPct = calculatePercentDelta(summaryA.income, summaryB.income);

  const savingsDiffRub =
    Math.round((summaryA.savings - summaryB.savings) * 100) / 100;

  const savingsRateDiffPp =
    summaryA.savingsRate !== null && summaryB.savingsRate !== null
      ? Math.round((summaryA.savingsRate - summaryB.savingsRate) * 10) / 10
      : null;

  // Блок 2: Cumulative Burn Rate
  const burnRate = useMemo(
    () => buildBurnRateSeries(monthA, txA, monthB, txB),
    [monthA, txA, monthB, txB]
  );

  // Строка-инсайт
  const insight = useMemo(
    () =>
      buildAnalyticsInsight(
        monthA,
        txA,
        monthB,
        txB,
        burnRate.defaultSelectedDay
      ),
    [monthA, txA, monthB, txB, burnRate.defaultSelectedDay]
  );

  // Блок 3: Сравнение 10 категорий
  const categoryItems = useMemo(() => {
    const items = buildCategoryComparison(txA, txB);
    return [...items].sort((a, b) => {
      const aEmpty = a.amountA === 0 && a.amountB === 0;
      const bEmpty = b.amountA === 0 && b.amountB === 0;
      if (aEmpty !== bEmpty) return aEmpty ? 1 : -1;

      if (categorySort === 'growth') {
        if (b.diffRub !== a.diffRub) return b.diffRub - a.diffRub;
      }
      if (b.amountA !== a.amountA) return b.amountA - a.amountA;
      return b.amountB - a.amountB;
    });
  }, [txA, txB, categorySort]);

  const maxExpenseCatAmount = useMemo(() => {
    let max = 0;
    for (const item of categoryItems) {
      if (item.isIncome) continue;
      if (item.amountA > max) max = item.amountA;
      if (item.amountB > max) max = item.amountB;
    }
    return max;
  }, [categoryItems]);

  // Блок 4: Обязательные vs Свободные расходы
  const splitA = useMemo(() => calculateExpenseSplit(txA), [txA]);
  const splitB = useMemo(() => calculateExpenseSplit(txB), [txB]);

  const renderDeltaLabel = (
    diffRub: number,
    diffPct: number | null,
    invertColors = false
  ) => {
    const isNeutral = diffRub === 0;
    const isGood = invertColors ? diffRub < 0 : diffRub > 0;
    const colorClass = isNeutral
      ? 'text-[#71717A]'
      : isGood
        ? 'text-[#2E6F40]'
        : 'text-[#C2410C]';

    if (deltaUnit === 'rub') {
      return (
        <AmountText
          amount={diffRub}
          sign={diffRub > 0 ? 'plus' : diffRub < 0 ? 'auto' : 'none'}
          className={`text-[11px] font-semibold ${colorClass}`}
        />
      );
    }

    return (
      <span className={`tabular-nums text-[11px] font-semibold ${colorClass}`}>
        {formatSignedPercent(diffPct)}
      </span>
    );
  };

  const insightStyles =
    insight.tone === 'positive'
      ? {
          wrap: 'bg-[#E7F0E9]/85 border-[#CDE0D2]',
          iconWrap: 'bg-[#FFFFFF]/80 text-[#2E6F40]',
          title: 'text-[#1B4327]',
          detail: 'text-[#2E6F40]/90',
          Icon: TrendingDown,
        }
      : insight.tone === 'warning'
        ? {
            wrap: 'bg-[#F7EBE3]/85 border-[#EBD3C4]',
            iconWrap: 'bg-[#FFFFFF]/80 text-[#C2410C]',
            title: 'text-[#7C2D12]',
            detail: 'text-[#9A3412]/85',
            Icon: TrendingUp,
          }
        : {
            wrap: 'bg-[#FFFFFF] border-[#EAE7DF]',
            iconWrap: 'bg-[#F4F2EC] text-[#57534E]',
            title: 'text-[#18181B]',
            detail: 'text-[#71717A]',
            Icon: Sparkles,
          };

  const InsightIcon = insightStyles.Icon;

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#18181B]">
      <div className="max-w-md mx-auto min-h-screen flex flex-col px-4 pt-3 pb-10">
        {/* Единая шапка с сегментированным переключателем */}
        <div className="mb-4">
          <AppHeader analyticsHref={`/analytics?month=${monthA}`} />
        </div>

        {/* Двойной селектор [ Месяц А ▾ ] против [ Месяц Б ▾ ] */}
        <div className="bg-[#FFFFFF] border border-[#EAE7DF] rounded-2xl p-2 mb-4 shadow-xs flex items-center gap-2">
          <select
            aria-label="Месяц А"
            value={monthA}
            onChange={(e) => {
              setMonthA(e.target.value);
              setExpandedCategory(null);
            }}
            className="flex-1 min-w-0 px-2.5 py-2 bg-[#F7F6F2] border border-[#EAE7DF] rounded-xl text-xs font-semibold text-[#18181B] focus:outline-none focus:border-[#18181B] cursor-pointer"
          >
            {availableMonths.map((m) => (
              <option key={`a-${m}`} value={m}>
                {formatMonthYearRu(m)}
              </option>
            ))}
          </select>

          <span className="text-[11px] font-medium text-[#71717A] shrink-0">
            против
          </span>

          <select
            aria-label="Месяц Б"
            value={monthB}
            onChange={(e) => {
              setMonthB(e.target.value);
              setExpandedCategory(null);
            }}
            className="flex-1 min-w-0 px-2.5 py-2 bg-[#F7F6F2] border border-[#EAE7DF] rounded-xl text-xs font-medium text-[#71717A] focus:outline-none focus:border-[#18181B] cursor-pointer"
          >
            {availableMonths.map((m) => (
              <option key={`b-${m}`} value={m}>
                {formatMonthYearRu(m)}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-2xl bg-[#C2410C]/10 border border-[#C2410C]/20 text-xs text-[#C2410C]">
            {error}
          </div>
        )}

        {loading ? (
          <AnalyticsSkeleton />
        ) : (
          <div className="space-y-4">
            {/* Короткий вывод-инсайт одной строкой */}
            <section
              className={`rounded-2xl border p-3.5 shadow-xs flex items-start gap-3 ${insightStyles.wrap}`}
            >
              <span
                className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center ${insightStyles.iconWrap}`}
              >
                <InsightIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p
                  className={`text-[13px] font-semibold leading-snug ${insightStyles.title}`}
                >
                  {insight.headline}
                </p>
                {insight.detail && (
                  <p
                    className={`text-xs leading-relaxed mt-0.5 ${insightStyles.detail}`}
                  >
                    {insight.detail}
                  </p>
                )}
              </div>
            </section>

            {/* БЛОК 1: Сводная дельта (3 карточки) */}
            <section>
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#71717A]">
                  Сводка к {formatMonthYearRu(monthB).toLowerCase()}
                </span>

                <div className="inline-flex p-0.5 bg-[#EAE8E1] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setDeltaUnit('rub')}
                    className={`px-2 py-0.5 rounded-md text-[11px] tabular-nums font-semibold transition-colors cursor-pointer ${
                      deltaUnit === 'rub'
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    ₽
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeltaUnit('pct')}
                    className={`px-2 py-0.5 rounded-md text-[11px] tabular-nums font-semibold transition-colors cursor-pointer ${
                      deltaUnit === 'pct'
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    %
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {/* Расходы */}
                <div className="bg-[#FFFFFF] border border-[#EAE7DF] rounded-2xl p-3 shadow-xs min-w-0">
                  <span className="block text-[11px] text-[#71717A] mb-1">
                    Расходы
                  </span>
                  <AmountText
                    amount={summaryA.expense}
                    sign="none"
                    className="text-[14px] font-semibold text-[#18181B] block truncate"
                  />
                  <div className="mt-1 truncate">
                    {renderDeltaLabel(expenseDiffRub, expenseDiffPct, true)}
                  </div>
                </div>

                {/* Доходы */}
                <div className="bg-[#FFFFFF] border border-[#EAE7DF] rounded-2xl p-3 shadow-xs min-w-0">
                  <span className="block text-[11px] text-[#71717A] mb-1">
                    Доходы
                  </span>
                  <AmountText
                    amount={summaryA.income}
                    sign="none"
                    className="text-[14px] font-semibold text-[#2E6F40] block truncate"
                  />
                  <div className="mt-1 truncate">
                    {renderDeltaLabel(incomeDiffRub, incomeDiffPct, false)}
                  </div>
                </div>

                {/* Норма сбережений */}
                <div className="bg-[#FFFFFF] border border-[#EAE7DF] rounded-2xl p-3 shadow-xs min-w-0">
                  <span className="block text-[11px] text-[#71717A] mb-1">
                    Сбережения
                  </span>
                  <div
                    className={`tabular-nums text-[14px] font-semibold truncate ${
                      summaryA.savingsRate === null
                        ? 'text-[#71717A]'
                        : summaryA.savingsRate < 0
                          ? 'text-[#C2410C]'
                          : 'text-[#2E6F40]'
                    }`}
                  >
                    {summaryA.savingsRate === null
                      ? '—'
                      : `${summaryA.savingsRate}%`}
                  </div>
                  <div className="mt-1 truncate">
                    {deltaUnit === 'rub' ? (
                      renderDeltaLabel(savingsDiffRub, null, false)
                    ) : savingsRateDiffPp === null ? (
                      <span className="tabular-nums text-[11px] text-[#71717A]">
                        —
                      </span>
                    ) : (
                      <span
                        className={`tabular-nums text-[11px] font-semibold ${
                          savingsRateDiffPp > 0
                            ? 'text-[#2E6F40]'
                            : savingsRateDiffPp < 0
                              ? 'text-[#C2410C]'
                              : 'text-[#71717A]'
                        }`}
                      >
                        {savingsRateDiffPp > 0
                          ? `+${savingsRateDiffPp} п.п.`
                          : `${savingsRateDiffPp} п.п.`}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* БЛОК 2: Темп трат день ко дню */}
            <BurnRateChart
              monthA={monthA}
              monthB={monthB}
              points={burnRate.points}
              maxValue={burnRate.maxValue}
              defaultSelectedDay={burnRate.defaultSelectedDay}
              maxDays={burnRate.maxDays}
            />

            {/* БЛОК 3: Сравнение 10 категорий */}
            <section className="bg-[#FFFFFF] border border-[#EAE7DF] rounded-3xl p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#18181B]">
                    Сравнение категорий
                  </h2>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    Нажмите на категорию для топ-3 операций
                  </p>
                </div>

                <div className="inline-flex p-0.5 bg-[#EAE8E1] rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => setCategorySort('amount')}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      categorySort === 'amount'
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    По сумме
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategorySort('growth')}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      categorySort === 'growth'
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    По росту
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[#F2EFE8]">
                {categoryItems.map((item) => {
                  const isExpanded = expandedCategory === item.category;
                  const isEmptyBoth = item.amountA === 0 && item.amountB === 0;
                  const meta = getCategoryMeta(item.category);
                  const CategoryIcon = meta.icon;

                  const scaleMax = item.isIncome
                    ? Math.max(item.amountA, item.amountB, 1)
                    : Math.max(maxExpenseCatAmount, 1);

                  const widthA =
                    item.amountA > 0
                      ? Math.max((item.amountA / scaleMax) * 100, 3)
                      : 0;
                  const widthB =
                    item.amountB > 0
                      ? Math.max((item.amountB / scaleMax) * 100, 3)
                      : 0;

                  const isGrowthBad = item.isIncome
                    ? item.diffRub < 0
                    : item.diffRub > 0;
                  const isGrowthGood = item.isIncome
                    ? item.diffRub > 0
                    : item.diffRub < 0;

                  const badgeClass =
                    item.diffRub === 0
                      ? 'bg-[#F7F6F2] text-[#71717A]'
                      : isGrowthBad
                        ? 'bg-[#C2410C]/10 text-[#C2410C]'
                        : isGrowthGood
                          ? 'bg-[#2E6F40]/10 text-[#2E6F40]'
                          : 'bg-[#F7F6F2] text-[#71717A]';

                  return (
                    <div
                      key={item.category}
                      className={`py-3 first:pt-1 last:pb-1 ${
                        isEmptyBoth ? 'opacity-45' : ''
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isEmptyBoth}
                        onClick={() =>
                          setExpandedCategory(isExpanded ? null : item.category)
                        }
                        className="w-full text-left cursor-pointer disabled:cursor-default"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-xl shrink-0 flex items-center justify-center ${meta.bgClass} ${meta.textClass}`}
                            >
                              <CategoryIcon className="w-3.5 h-3.5" />
                            </span>

                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-[13px] font-medium text-[#18181B] truncate">
                                {item.category}
                              </span>
                              {!isEmptyBoth &&
                                (isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                                ))}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <AmountText
                              amount={item.amountA}
                              sign="none"
                              className="text-[13px] font-semibold text-[#18181B]"
                            />
                            {!isEmptyBoth && (
                              <span
                                className={`tabular-nums text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${badgeClass}`}
                              >
                                {formatSignedPercent(item.diffPercent)}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Парные горизонтальные полосы: Месяц А vs Месяц Б */}
                        <div className="space-y-1 pl-9">
                          <div className="h-2 w-full bg-[#F4F2EC] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${widthA}%`,
                                backgroundColor: item.isIncome
                                  ? '#2E6F40'
                                  : meta.dotColor,
                              }}
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 flex-1 bg-[#F4F2EC] rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#C8C5BC] transition-all duration-300"
                                style={{ width: `${widthB}%` }}
                              />
                            </div>
                            <AmountText
                              amount={item.amountB}
                              sign="none"
                              className="text-[10px] text-[#71717A] shrink-0"
                            />
                          </div>
                        </div>
                      </button>

                      {/* Раскрытие топ-3 операций за оба месяца */}
                      {isExpanded && (
                        <div className="mt-3 p-3 rounded-2xl bg-[#F7F6F2] border border-[#EAE7DF] space-y-3">
                          <div>
                            <div className="text-[11px] font-semibold text-[#18181B] mb-1.5">
                              {formatMonthYearRu(monthA)} — топ-3
                            </div>
                            {item.topA.length === 0 ? (
                              <p className="text-[11px] text-[#71717A]">
                                Операций нет
                              </p>
                            ) : (
                              <div className="space-y-1">
                                {item.topA.map((tx) => (
                                  <div
                                    key={tx.id}
                                    className="flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="truncate text-[#18181B]">
                                      {tx.title}{' '}
                                      <span className="tabular-nums text-[10px] text-[#71717A]">
                                        {formatShortDate(tx.created_at)}
                                      </span>
                                    </span>
                                    <AmountText
                                      amount={Number(tx.amount)}
                                      sign="none"
                                      className="font-medium text-[#18181B] shrink-0"
                                    />
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="pt-2 border-t border-[#EAE7DF]">
                            <div className="text-[11px] font-semibold text-[#71717A] mb-1.5">
                              {formatMonthYearRu(monthB)} — топ-3
                            </div>
                            {item.topB.length === 0 ? (
                              <p className="text-[11px] text-[#71717A]">
                                Операций нет
                              </p>
                            ) : (
                              <div className="space-y-1">
                                {item.topB.map((tx) => (
                                  <div
                                    key={tx.id}
                                    className="flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="truncate text-[#71717A]">
                                      {tx.title}{' '}
                                      <span className="tabular-nums text-[10px] text-[#71717A]/80">
                                        {formatShortDate(tx.created_at)}
                                      </span>
                                    </span>
                                    <AmountText
                                      amount={Number(tx.amount)}
                                      sign="none"
                                      className="font-medium text-[#71717A] shrink-0"
                                    />
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* БЛОК 4: Обязательные vs Свободные расходы */}
            <section className="bg-[#FFFFFF] border border-[#EAE7DF] rounded-3xl p-4 shadow-xs">
              <div className="mb-3">
                <h2 className="text-sm font-semibold text-[#18181B]">
                  Обязательные и свободные расходы
                </h2>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Доля оплаченных обязательств против повседневных трат
                </p>
              </div>

              <div className="flex items-center gap-4 text-xs text-[#71717A] mb-3.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#C2410C]" />
                  <span>Обязательные</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#18181B]" />
                  <span>Свободные</span>
                </div>
              </div>

              <div className="space-y-4">
                {[
                  {
                    label: formatMonthYearRu(monthA),
                    split: splitA,
                    muted: false,
                  },
                  {
                    label: formatMonthYearRu(monthB),
                    split: splitB,
                    muted: true,
                  },
                ].map(({ label, split, muted }) => (
                  <div key={label} className={muted ? 'opacity-80' : ''}>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <span className="text-xs font-semibold text-[#18181B]">
                        {label}
                      </span>
                      <AmountText
                        amount={split.total}
                        sign="none"
                        className="text-xs text-[#71717A]"
                      />
                    </div>

                    {split.total === 0 ? (
                      <div className="h-3 w-full rounded-full bg-[#F7F6F2] border border-[#EAE7DF]" />
                    ) : (
                      <div className="h-3 w-full rounded-full bg-[#F7F6F2] overflow-hidden flex gap-0.5">
                        {split.obligatoryPct > 0 && (
                          <div
                            className="h-full bg-[#C2410C] first:rounded-l-full last:rounded-r-full transition-all duration-300"
                            style={{ width: `${split.obligatoryPct}%` }}
                          />
                        )}
                        {split.discretionaryPct > 0 && (
                          <div
                            className="h-full bg-[#18181B] first:rounded-l-full last:rounded-r-full transition-all duration-300"
                            style={{ width: `${split.discretionaryPct}%` }}
                          />
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px]">
                      <span className="text-[#C2410C]">
                        Обязат.:{' '}
                        <span className="tabular-nums font-semibold">
                          {split.obligatoryPct}%
                        </span>{' '}
                        <span className="text-[#71717A]">
                          (
                          <AmountText amount={split.obligatory} sign="none" />)
                        </span>
                      </span>
                      <span className="text-[#18181B]">
                        Своб.:{' '}
                        <span className="tabular-nums font-semibold">
                          {split.discretionaryPct}%
                        </span>{' '}
                        <span className="text-[#71717A]">
                          (
                          <AmountText
                            amount={split.discretionary}
                            sign="none"
                          />
                          )
                        </span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}