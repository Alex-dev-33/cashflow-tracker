import {
  CATEGORIES,
  type Category,
  type Transaction,
} from '@/types/database';
import { getCurrentMonthYear, getMonthYearFromISO } from '@/lib/format';

export interface PeriodSummary {
  income: number;
  expense: number;
  savings: number;
  savingsRate: number | null; // null, если доходов за месяц не было
}

export interface BurnRatePoint {
  day: number;
  cumulativeA: number | null; // null для будущих дней незавершённого месяца
  cumulativeB: number | null;
}

export interface CategoryComparisonItem {
  category: Category;
  isIncome: boolean;
  amountA: number;
  amountB: number;
  diffRub: number;
  diffPercent: number | null;
  topA: Transaction[];
  topB: Transaction[];
}

export interface ExpenseSplit {
  obligatory: number;
  discretionary: number;
  total: number;
  obligatoryPct: number;
  discretionaryPct: number;
}

export interface AnalyticsInsight {
  tone: 'positive' | 'warning' | 'neutral';
  headline: string;
  detail: string | null;
}

const MONTHS_PREPOSITIONAL = [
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

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatMonthPrepositional(
  targetMonth: string,
  referenceMonth: string
): string {
  const [targetYear, targetMonthStr] = targetMonth.split('-');
  const [refYear] = referenceMonth.split('-');
  const idx = Number(targetMonthStr) - 1;
  const name = MONTHS_PREPOSITIONAL[idx] ?? targetMonth;
  return targetYear !== refYear ? `${name} ${targetYear}` : name;
}

export function isValidMonthYear(value: string | null): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function getDaysInMonth(monthYear: string): number {
  const [yearStr, monthStr] = monthYear.split('-');
  return new Date(Number(yearStr), Number(monthStr), 0).getDate();
}

export function calculatePeriodSummary(
  transactions: Transaction[]
): PeriodSummary {
  let income = 0;
  let expense = 0;

  for (const tx of transactions) {
    const amount = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      income += amount;
    } else {
      expense += amount;
    }
  }

  const cleanIncome = round2(income);
  const cleanExpense = round2(expense);
  const savings = round2(cleanIncome - cleanExpense);
  const savingsRate =
    cleanIncome > 0
      ? Math.round(((cleanIncome - cleanExpense) / cleanIncome) * 1000) / 10
      : null;

  return {
    income: cleanIncome,
    expense: cleanExpense,
    savings,
    savingsRate,
  };
}

export function calculatePercentDelta(
  current: number,
  previous: number
): number | null {
  if (previous <= 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function buildBurnRateSeries(
  monthA: string,
  txA: Transaction[],
  monthB: string,
  txB: Transaction[]
): {
  points: BurnRatePoint[];
  maxValue: number;
  defaultSelectedDay: number;
  maxDays: number;
} {
  const currentMonth = getCurrentMonthYear();
  const todayDay = new Date().getDate();

  const daysInA = getDaysInMonth(monthA);
  const daysInB = getDaysInMonth(monthB);
  const maxDays = Math.max(daysInA, daysInB);

  const dailyA = new Array<number>(32).fill(0);
  const dailyB = new Array<number>(32).fill(0);

  let maxTxDayA = 0;
  for (const tx of txA) {
    if (tx.type !== 'expense') continue;
    const day = new Date(tx.created_at).getDate();
    if (day >= 1 && day <= 31) {
      dailyA[day] += Number(tx.amount) || 0;
      if (day > maxTxDayA) maxTxDayA = day;
    }
  }

  let maxTxDayB = 0;
  for (const tx of txB) {
    if (tx.type !== 'expense') continue;
    const day = new Date(tx.created_at).getDate();
    if (day >= 1 && day <= 31) {
      dailyB[day] += Number(tx.amount) || 0;
      if (day > maxTxDayB) maxTxDayB = day;
    }
  }

  const getCutoffDay = (month: string, daysInM: number, maxTxDay: number) => {
    if (month === currentMonth) {
      return Math.min(daysInM, Math.max(todayDay, maxTxDay));
    }
    if (month > currentMonth) {
      return maxTxDay;
    }
    return daysInM;
  };

  const cutoffA = getCutoffDay(monthA, daysInA, maxTxDayA);
  const cutoffB = getCutoffDay(monthB, daysInB, maxTxDayB);

  const points: BurnRatePoint[] = [];
  let runningA = 0;
  let runningB = 0;
  let maxValue = 0;

  for (let day = 1; day <= maxDays; day++) {
    let valA: number | null = null;
    if (day <= cutoffA) {
      runningA = round2(runningA + dailyA[day]);
      valA = runningA;
      if (valA > maxValue) maxValue = valA;
    }

    let valB: number | null = null;
    if (day <= cutoffB) {
      runningB = round2(runningB + dailyB[day]);
      valB = runningB;
      if (valB > maxValue) maxValue = valB;
    }

    points.push({
      day,
      cumulativeA: valA,
      cumulativeB: valB,
    });
  }

  const defaultSelectedDay =
    cutoffA > 0 ? cutoffA : cutoffB > 0 ? cutoffB : Math.min(todayDay, maxDays);

  return {
    points,
    maxValue,
    defaultSelectedDay,
    maxDays,
  };
}

export function buildAnalyticsInsight(
  monthA: string,
  txA: Transaction[],
  monthB: string,
  txB: Transaction[],
  compareDay: number
): AnalyticsInsight {
  if (monthA === monthB) {
    return {
      tone: 'neutral',
      headline: 'Выбран один и тот же месяц',
      detail: 'Выберите другой период справа, чтобы увидеть сравнение темпа трат.',
    };
  }

  const currentMonth = getCurrentMonthYear();
  const daysInA = getDaysInMonth(monthA);
  const isPartialMonthA = monthA === currentMonth && compareDay < daysInA;
  const maxDayForFilter = isPartialMonthA ? compareDay : 31;

  const byCatA = new Map<Category, number>();
  const byCatB = new Map<Category, number>();
  let totalA = 0;
  let totalB = 0;

  for (const tx of txA) {
    if (tx.type !== 'expense') continue;
    const day = new Date(tx.created_at).getDate();
    if (day > maxDayForFilter) continue;
    const amount = Number(tx.amount) || 0;
    totalA += amount;
    byCatA.set(tx.category, (byCatA.get(tx.category) ?? 0) + amount);
  }

  for (const tx of txB) {
    if (tx.type !== 'expense') continue;
    const day = new Date(tx.created_at).getDate();
    if (day > maxDayForFilter) continue;
    const amount = Number(tx.amount) || 0;
    totalB += amount;
    byCatB.set(tx.category, (byCatB.get(tx.category) ?? 0) + amount);
  }

  totalA = round2(totalA);
  totalB = round2(totalB);

  const monthBPrep = formatMonthPrepositional(monthB, monthA);
  const monthAPrep = formatMonthPrepositional(monthA, monthB);
  const prefix = isPartialMonthA
    ? `К ${compareDay}-му числу`
    : `В ${monthAPrep}`;

  if (totalA === 0 && totalB === 0) {
    return {
      tone: 'neutral',
      headline: 'За выбранные периоды расходов пока нет',
      detail: 'Как только появятся траты, здесь появится краткий разбор динамики.',
    };
  }

  if (totalB === 0 && totalA > 0) {
    let topCat: Category | null = null;
    let topVal = 0;
    for (const [cat, val] of byCatA.entries()) {
      if (val > topVal) {
        topVal = val;
        topCat = cat;
      }
    }
    return {
      tone: 'neutral',
      headline: `${prefix} траты начались, а в ${monthBPrep} за этот срок расходов не было`,
      detail: topCat ? `Крупнейшая категория — «${topCat}».` : null,
    };
  }

  if (totalA === 0 && totalB > 0) {
    return {
      tone: 'positive',
      headline: `${prefix} расходов пока нет`,
      detail: `В ${monthBPrep} к этому моменту траты уже были — хороший запас по темпу.`,
    };
  }

  const diffRub = round2(totalA - totalB);
  const pct = Math.round((Math.abs(diffRub) / totalB) * 100);

  // Ищем категорию, давшую максимальный вклад в ту же сторону, что и общее отклонение
  let driverCategory: Category | null = null;
  let maxDriverMagnitude = 0;

  for (const cat of CATEGORIES) {
    if (cat === 'Доходы') continue;
    const diffCat = (byCatA.get(cat) ?? 0) - (byCatB.get(cat) ?? 0);
    if (diffRub > 0 && diffCat > maxDriverMagnitude) {
      maxDriverMagnitude = diffCat;
      driverCategory = cat;
    } else if (diffRub < 0 && -diffCat > maxDriverMagnitude) {
      maxDriverMagnitude = -diffCat;
      driverCategory = cat;
    }
  }

  if (pct < 3) {
    return {
      tone: 'neutral',
      headline: `${prefix} темп трат почти совпадает с тем, что было в ${monthBPrep}`,
      detail: 'Отклонение менее 3% — расходы идут в привычном ритме.',
    };
  }

  if (diffRub < 0) {
    return {
      tone: 'positive',
      headline: `${prefix} потрачено на ${pct}% меньше, чем в ${monthBPrep}`,
      detail: driverCategory
        ? `Основную экономию дала категория «${driverCategory}».`
        : null,
    };
  }

  return {
    tone: 'warning',
    headline: `${prefix} потрачено на ${pct}% больше, чем в ${monthBPrep}`,
    detail: driverCategory
      ? `Основной вклад в рост — категория «${driverCategory}».`
      : null,
  };
}

export function buildCategoryComparison(
  txA: Transaction[],
  txB: Transaction[]
): CategoryComparisonItem[] {
  const byCategoryA = new Map<Category, Transaction[]>();
  const byCategoryB = new Map<Category, Transaction[]>();

  for (const cat of CATEGORIES) {
    byCategoryA.set(cat, []);
    byCategoryB.set(cat, []);
  }

  for (const tx of txA) {
    byCategoryA.get(tx.category)?.push(tx);
  }

  for (const tx of txB) {
    byCategoryB.get(tx.category)?.push(tx);
  }

  return CATEGORIES.map((category) => {
    const listA = byCategoryA.get(category) ?? [];
    const listB = byCategoryB.get(category) ?? [];

    const amountA = round2(
      listA.reduce((acc, tx) => acc + (Number(tx.amount) || 0), 0)
    );
    const amountB = round2(
      listB.reduce((acc, tx) => acc + (Number(tx.amount) || 0), 0)
    );

    const topA = [...listA]
      .sort((a, b) => Number(b.amount) - Number(a.amount))
      .slice(0, 3);
    const topB = [...listB]
      .sort((a, b) => Number(b.amount) - Number(a.amount))
      .slice(0, 3);

    return {
      category,
      isIncome: category === 'Доходы',
      amountA,
      amountB,
      diffRub: round2(amountA - amountB),
      diffPercent: calculatePercentDelta(amountA, amountB),
      topA,
      topB,
    };
  });
}

export function calculateExpenseSplit(
  transactions: Transaction[]
): ExpenseSplit {
  let obligatory = 0;
  let discretionary = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const amount = Number(tx.amount) || 0;
    const isObligation =
      tx.input_method === 'obligation' || Boolean(tx.obligation_id);

    if (isObligation) {
      obligatory += amount;
    } else {
      discretionary += amount;
    }
  }

  const cleanObligatory = round2(obligatory);
  const cleanDiscretionary = round2(discretionary);
  const total = round2(cleanObligatory + cleanDiscretionary);

  const obligatoryPct =
    total > 0 ? Math.round((cleanObligatory / total) * 100) : 0;
  const discretionaryPct = total > 0 ? 100 - obligatoryPct : 0;

  return {
    obligatory: cleanObligatory,
    discretionary: cleanDiscretionary,
    total,
    obligatoryPct,
    discretionaryPct,
  };
}

export function collectAvailableMonths(
  txDates: Array<{ created_at: string }>,
  obMonths: Array<{ month_year: string }>,
  mustInclude: string[]
): string[] {
  const monthSet = new Set<string>(mustInclude);

  for (const row of txDates) {
    if (row.created_at) {
      monthSet.add(getMonthYearFromISO(row.created_at));
    }
  }

  for (const row of obMonths) {
    if (isValidMonthYear(row.month_year)) {
      monthSet.add(row.month_year);
    }
  }

  return Array.from(monthSet).sort((a, b) => b.localeCompare(a));
}