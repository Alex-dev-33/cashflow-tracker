import type { Obligation, Transaction } from '@/types/database';

export interface MonthMetrics {
  income: number;
  expense: number;
  carryover: number;
  balance: number;
  unpaidObligations: number;
  goalsSaved: number;
  safeToSpend: number;
}

export type DailyLimitMetrics =
  | {
      mode: 'today';
      dailyBudget: number;
      leftToday: number;
      overspentToday: number;
      todayDiscretionaryExpenses: number;
      remainingDaysInclusive: number;
      isExhausted: boolean;
    }
  | {
      mode: 'past_average';
      averageDailyExpense: number;
    };

const MONTHS_RU = [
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
];

const MONTHS_GENITIVE_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Возвращает текущий месяц в формате YYYY-MM */
export function getCurrentMonthYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/** Сдвигает месяц YYYY-MM на delta (-1 назад, +1 вперед) */
export function shiftMonthYear(monthYear: string, delta: number): string {
  const [yearStr, monthStr] = monthYear.split('-');
  const date = new Date(Number(yearStr), Number(monthStr) - 1 + delta, 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/** Форматирует '2026-11' -> 'Ноябрь 2026' */
export function formatMonthYearRu(monthYear: string): string {
  const [yearStr, monthStr] = monthYear.split('-');
  const monthIndex = Number(monthStr) - 1;
  return `${MONTHS_RU[monthIndex] ?? monthStr} ${yearStr}`;
}

/** Возвращает ISO-границы [start, end) выбранного месяца по локальному времени */
export function getMonthBoundsISO(monthYear: string): {
  startISO: string;
  endISO: string;
} {
  const [yearStr, monthStr] = monthYear.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;

  const start = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const end = new Date(year, monthIndex + 1, 1, 0, 0, 0, 0);

  return {
    startISO: start.toISOString(),
    endISO: end.toISOString(),
  };
}

/** Преобразует Date или ISO-строку в YYYY-MM-DD (для input type="date") */
export function toDateInputValue(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Возвращает YYYY-MM для переданной ISO-строки по локальному времени */
export function getMonthYearFromISO(iso: string): string {
  const d = new Date(iso);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/** Подбирает дату по умолчанию для новой операции в выбранном месяце */
export function getDefaultDateForMonth(monthYear: string): string {
  if (monthYear === getCurrentMonthYear()) {
    return toDateInputValue(new Date());
  }
  return `${monthYear}-01`;
}

/** Возвращает опорную дату внутри выбранного месяца (для ИИ-ввода) */
export function getReferenceDateForMonth(monthYear: string): Date {
  const now = new Date();
  if (monthYear === getCurrentMonthYear()) {
    return now;
  }
  const [yearStr, monthStr] = monthYear.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const lastDayOfMonth = new Date(year, monthIndex + 1, 0).getDate();
  const safeDay = Math.min(now.getDate(), lastDayOfMonth);
  return new Date(year, monthIndex, safeDay, 12, 0, 0, 0);
}

/** Преобразует YYYY-MM-DD в ISO-строку без сдвига дня из-за часового пояса */
export function dateInputToISO(dateStr: string): string {
  const todayStr = toDateInputValue(new Date());
  if (dateStr === todayStr) {
    return new Date().toISOString();
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0).toISOString();
}

/** Вычисляет ISO-дату операции по смещению date_offset_days относительно выбранного месяца */
export function getISOFromDateOffset(
  offsetDays: number,
  baseMonthYear?: string
): string {
  const isCurrent = !baseMonthYear || baseMonthYear === getCurrentMonthYear();

  if (isCurrent) {
    if (!offsetDays || offsetDays === 0) {
      return new Date().toISOString();
    }
    const target = new Date();
    target.setDate(target.getDate() + offsetDays);
    target.setHours(12, 0, 0, 0);
    return target.toISOString();
  }

  const target = getReferenceDateForMonth(baseMonthYear);
  if (offsetDays) {
    target.setDate(target.getDate() + offsetDays);
  }
  target.setHours(12, 0, 0, 0);
  return target.toISOString();
}

/** Возвращает ISO-дату внутри выбранного месяца (для оплаты обязательств не в текущем месяце) */
export function getPaymentTimestampForMonth(
  monthYear: string,
  dueDay: number
): string {
  if (monthYear === getCurrentMonthYear()) {
    return new Date().toISOString();
  }
  const [yearStr, monthStr] = monthYear.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const lastDayOfMonth = new Date(year, monthIndex + 1, 0).getDate();
  const safeDay = Math.min(Math.max(1, dueDay), lastDayOfMonth);
  return new Date(year, monthIndex, safeDay, 12, 0, 0, 0).toISOString();
}

/** Форматирует заголовок дня в ленте истории: 'Сегодня', 'Вчера' или '18 ноября' */
export function formatDayHeader(dateKey: string): string {
  const todayKey = toDateInputValue(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toDateInputValue(yesterday);

  if (dateKey === todayKey) return 'Сегодня';
  if (dateKey === yesterdayKey) return 'Вчера';

  const [, monthStr, dayStr] = dateKey.split('-');
  const monthIndex = Number(monthStr) - 1;
  return `${Number(dayStr)} ${MONTHS_GENITIVE_RU[monthIndex] ?? monthStr}`;
}

/** Форматирует дату вида '2026-12-25' -> '25 декабря' (или с годом, если год другой) */
export function formatShortDateRu(dateStr: string): string {
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const monthIndex = Number(monthStr) - 1;
  const monthName = MONTHS_GENITIVE_RU[monthIndex] ?? monthStr;
  const currentYear = String(new Date().getFullYear());
  const base = `${Number(dayStr)} ${monthName}`;
  return yearStr && yearStr !== currentYear ? `${base} ${yearStr}` : base;
}

/** Форматирует сумму в рублях: 12500 -> '12 500 ₽', -350 -> '−350 ₽' */
export function formatRub(
  value: number,
  options?: { showPlus?: boolean }
): string {
  const isNegative = value < 0;
  const abs = Math.abs(value);
  const formatted = new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(abs);

  if (isNegative) return `−${formatted} ₽`;
  if (options?.showPlus && value > 0) return `+${formatted} ₽`;
  return `${formatted} ₽`;
}

/** Детерминированный расчет всех финансовых метрик месяца с учетом переходящего остатка и целей */
export function calculateMonthMetrics(
  transactions: Transaction[],
  obligations: Obligation[],
  carryover = 0,
  goalsSaved = 0
): MonthMetrics {
  let income = 0;
  let expense = 0;

  for (const t of transactions) {
    const amount = Number(t.amount) || 0;
    if (t.type === 'income') {
      income += amount;
    } else {
      expense += amount;
    }
  }

  let unpaidObligations = 0;
  for (const ob of obligations) {
    if (!ob.is_paid) {
      unpaidObligations += Number(ob.amount) || 0;
    }
  }

  const cleanCarryover = round2(Number.isFinite(carryover) ? carryover : 0);
  const cleanIncome = round2(income);
  const cleanExpense = round2(expense);
  const balance = round2(cleanCarryover + cleanIncome - cleanExpense);
  const cleanUnpaid = round2(unpaidObligations);
  const cleanGoalsSaved = round2(
    Number.isFinite(goalsSaved) ? Math.max(0, goalsSaved) : 0
  );
  const safeToSpend = round2(balance - cleanUnpaid - cleanGoalsSaved);

  return {
    income: cleanIncome,
    expense: cleanExpense,
    carryover: cleanCarryover,
    balance,
    unpaidObligations: cleanUnpaid,
    goalsSaved: cleanGoalsSaved,
    safeToSpend,
  };
}

/**
 * Умный дневной лимит для текущего месяца (фиксированный бюджет на утро дня):
 * dailyBudget = (safeToSpend + todayDiscretionaryExpenses) / remainingDaysInclusive
 * leftToday = dailyBudget - todayDiscretionaryExpenses
 * Оплаченные сегодня обязательства не уменьшают дневной лимит.
 * Для прошлых месяцев возвращает средний расход в день; для будущих — null.
 */
export function calculateDailyLimit(
  monthYear: string,
  transactions: Transaction[],
  safeToSpend: number
): DailyLimitMetrics | null {
  const now = new Date();
  const currentMonth = getCurrentMonthYear();

  if (monthYear > currentMonth) {
    return null;
  }

  const [yearStr, monthStr] = monthYear.split('-');
  const daysInMonth = new Date(Number(yearStr), Number(monthStr), 0).getDate();

  if (monthYear < currentMonth) {
    let totalExpense = 0;
    for (const tx of transactions) {
      if (tx.type === 'expense') {
        totalExpense += Number(tx.amount) || 0;
      }
    }
    if (totalExpense <= 0) {
      return null;
    }
    return {
      mode: 'past_average',
      averageDailyExpense: Math.round(totalExpense / daysInMonth),
    };
  }

  const todayKey = toDateInputValue(now);
  const remainingDaysInclusive = Math.max(1, daysInMonth - now.getDate() + 1);

  let todayDiscretionaryExpenses = 0;
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const isObligation =
      tx.input_method === 'obligation' || Boolean(tx.obligation_id);
    if (isObligation) continue;
    if (toDateInputValue(tx.created_at) === todayKey) {
      todayDiscretionaryExpenses += Number(tx.amount) || 0;
    }
  }

  const cleanTodaySpent = round2(todayDiscretionaryExpenses);
  const morningSafeToSpend = round2(safeToSpend + cleanTodaySpent);

  if (morningSafeToSpend <= 0) {
    return {
      mode: 'today',
      dailyBudget: 0,
      leftToday: 0,
      overspentToday: cleanTodaySpent,
      todayDiscretionaryExpenses: cleanTodaySpent,
      remainingDaysInclusive,
      isExhausted: true,
    };
  }

  const dailyBudget = Math.round(morningSafeToSpend / remainingDaysInclusive);
  const leftToday = round2(dailyBudget - cleanTodaySpent);
  const overspentToday = leftToday < 0 ? round2(Math.abs(leftToday)) : 0;

  return {
    mode: 'today',
    dailyBudget,
    leftToday: Math.max(0, leftToday),
    overspentToday,
    todayDiscretionaryExpenses: cleanTodaySpent,
    remainingDaysInclusive,
    isExhausted: false,
  };
}

/** Проверяет, попадает ли дата в последние 3 дня календарного месяца (включая 31-е и февраль) */
export function isEndOfMonthWindow(date: Date = new Date()): boolean {
  const year = date.getFullYear();
  const monthIndex = date.getMonth();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  return daysInMonth - date.getDate() <= 2;
}

/** Форматирует целевой месяц: 'декабрь' (в том же году) или 'январь 2027' (при смене года) */
export function formatTargetMonthLabel(
  sourceMonth: string,
  targetMonth: string
): string {
  const [sourceYear] = sourceMonth.split('-');
  const [targetYear, targetMonthStr] = targetMonth.split('-');
  const monthIndex = Number(targetMonthStr) - 1;
  const monthName = (MONTHS_RU[monthIndex] ?? targetMonthStr).toLowerCase();
  return sourceYear === targetYear ? monthName : `${monthName} ${targetYear}`;
}