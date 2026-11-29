'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type {
  Category,
  Goal,
  InputMethod,
  Obligation,
  Transaction,
  TransactionType,
} from '@/types/database';
import {
  calculateDailyLimit,
  calculateMonthMetrics,
  formatMonthYearRu,
  formatRub,
  formatTargetMonthLabel,
  getCurrentMonthYear,
  getISOFromDateOffset,
  getMonthBoundsISO,
  getMonthYearFromISO,
  getPaymentTimestampForMonth,
  getReferenceDateForMonth,
  isEndOfMonthWindow,
  shiftMonthYear,
  toDateInputValue,
} from '@/lib/format';
import { normalizeTags } from '@/lib/tags';
import { triggerHaptic } from '@/lib/haptics';
import { usePrivacy } from '@/context/PrivacyContext';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { AppHeader } from '@/components/AppHeader';
import { AmountText } from '@/components/AmountText';
import { AnimatedAmountText } from '@/components/AnimatedAmountText';
import {
  GoalsSkeleton,
  HistorySkeleton,
  ObligationsSkeleton,
} from '@/components/Skeletons';
import { HistoryList } from '@/components/HistoryList';
import { ObligationsList } from '@/components/ObligationsList';
import { GoalsList } from '@/components/GoalsList';
import { BottomDock, type ToastState } from '@/components/BottomDock';
import { TransactionSheet } from '@/components/TransactionSheet';
import { ObligationSheet } from '@/components/ObligationSheet';
import { GoalSheet } from '@/components/GoalSheet';
import {
  GoalTransferSheet,
  type GoalTransferRequest,
} from '@/components/GoalTransferSheet';
import { MonthPickerSheet } from '@/components/MonthPickerSheet';
import { AccountSheet } from '@/components/AccountSheet';
import {
  RolloverObligationsSheet,
  type RolloverResult,
} from '@/components/RolloverObligationsSheet';

type ActiveTab = 'history' | 'obligations' | 'goals';
type HeroTone = 'emerald' | 'amber' | 'coral' | 'neutral';

interface DashboardShellProps {
  userEmail: string;
}

interface ParsedTransactionDTO {
  type: TransactionType;
  amount: number;
  category: Category;
  title: string;
  date_offset_days: number;
  tags?: string[];
}

interface ParseApiResponse {
  transactions: ParsedTransactionDTO[];
  transcript: string | null;
  error: string | null;
}

interface PendingDeleteState {
  tx: Transaction;
  month: string;
  timer: ReturnType<typeof setTimeout>;
}

const emptySubscribe = () => () => {};
const CARRYOVER_PAGE_SIZE = 1000;
const UNDO_DELETE_DELAY_MS = 4000;

async function postParseWithRetry(
  accessToken: string,
  buildFormData: () => FormData
): Promise<Response> {
  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fetch('/api/parse', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: buildFormData(),
      });
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    }
  }

  throw lastError;
}

const HERO_TONE_STYLES: Record<
  HeroTone,
  {
    glow: string;
    pillClass: string;
    dotClass: string;
    spentClass: string;
    barClass: string;
  }
> = {
  emerald: {
    glow: 'radial-gradient(circle at 100% 0%, rgba(16, 185, 129, 0.20) 0%, rgba(16, 185, 129, 0.05) 38%, rgba(24, 24, 27, 0) 70%)',
    pillClass:
      'bg-[#10B981]/15 text-[#6EE7B7] ring-1 ring-inset ring-[#6EE7B7]/15',
    dotClass: 'bg-[#6EE7B7]',
    spentClass: 'text-[#FAF9F6]',
    barClass: 'bg-[#34D399]',
  },
  amber: {
    glow: 'radial-gradient(circle at 100% 0%, rgba(245, 158, 11, 0.22) 0%, rgba(245, 158, 11, 0.05) 38%, rgba(24, 24, 27, 0) 70%)',
    pillClass:
      'bg-[#F59E0B]/15 text-[#FCD34D] ring-1 ring-inset ring-[#FCD34D]/15',
    dotClass: 'bg-[#FCD34D]',
    spentClass: 'text-[#FCD34D]',
    barClass: 'bg-[#FBBF24]',
  },
  coral: {
    glow: 'radial-gradient(circle at 100% 0%, rgba(239, 68, 68, 0.22) 0%, rgba(239, 68, 68, 0.05) 38%, rgba(24, 24, 27, 0) 70%)',
    pillClass:
      'bg-[#EF4444]/15 text-[#FCA5A5] ring-1 ring-inset ring-[#FCA5A5]/15',
    dotClass: 'bg-[#FCA5A5]',
    spentClass: 'text-[#FCA5A5]',
    barClass: 'bg-[#F87171]',
  },
  neutral: {
    glow: 'radial-gradient(circle at 100% 0%, rgba(255, 255, 255, 0.07) 0%, rgba(24, 24, 27, 0) 65%)',
    pillClass: 'bg-white/10 text-[#D4D4D8] ring-1 ring-inset ring-white/10',
    dotClass: 'bg-[#A1A1AA]',
    spentClass: 'text-[#FAF9F6]',
    barClass: 'bg-[#A1A1AA]',
  },
};

function pluralizeDaysRu(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'дней';
  if (mod10 === 1) return 'день';
  if (mod10 >= 2 && mod10 <= 4) return 'дня';
  return 'дней';
}

function pluralizeRemainingVerbRu(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  return mod10 === 1 && mod100 !== 11 ? 'Остался' : 'Осталось';
}

async function fetchCarryoverBalance(
  beforeISO: string
): Promise<{ balance: number; error: unknown | null }> {
  let balance = 0;
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('transactions')
      .select('type, amount')
      .lt('created_at', beforeISO)
      .order('id', { ascending: true })
      .range(from, from + CARRYOVER_PAGE_SIZE - 1);

    if (error) {
      return { balance: 0, error };
    }

    const rows =
      (data as Array<{ type: TransactionType; amount: number }> | null) ?? [];

    for (const row of rows) {
      const amount = Number(row.amount) || 0;
      balance += row.type === 'income' ? amount : -amount;
    }

    if (rows.length < CARRYOVER_PAGE_SIZE) {
      break;
    }
    from += CARRYOVER_PAGE_SIZE;
  }

  return { balance: Math.round(balance * 100) / 100, error: null };
}

async function queryMonthData(month: string) {
  const { startISO, endISO } = getMonthBoundsISO(month);
  const targetNextMonth = shiftMonthYear(month, 1);

  const [txResult, obResult, nextObCountResult, carryoverResult, goalsResult] =
    await Promise.all([
      supabase
        .from('transactions')
        .select('*')
        .gte('created_at', startISO)
        .lt('created_at', endISO)
        .order('created_at', { ascending: false }),
      supabase
        .from('obligations')
        .select('*')
        .eq('month_year', month)
        .order('is_paid', { ascending: true })
        .order('due_day', { ascending: true }),
      supabase
        .from('obligations')
        .select('id', { count: 'exact', head: true })
        .eq('month_year', targetNextMonth),
      fetchCarryoverBalance(startISO),
      supabase
        .from('goals')
        .select('*')
        .order('is_archived', { ascending: true })
        .order('created_at', { ascending: false }),
    ]);

  return {
    txResult,
    obResult,
    nextObCountResult,
    carryoverResult,
    goalsResult,
  };
}

export function DashboardShell({ userEmail }: DashboardShellProps) {
  const { isPrivate, togglePrivacy } = usePrivacy();

  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getCurrentMonthYear()
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('history');

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [obligations, setObligations] = useState<Obligation[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [carryoverBalance, setCarryoverBalance] = useState<number>(0);
  const [storedMonthsWithData, setStoredMonthsWithData] = useState<Set<string>>(
    () => new Set()
  );
  const [nextMonthObligationsCount, setNextMonthObligationsCount] = useState<
    number | null
  >(null);
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [dismissedMonths, setDismissedMonths] = useState<
    Record<string, boolean>
  >({});
  const [payingId, setPayingId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isParsingVoice, setIsParsingVoice] = useState(false);

  const pendingSaveRef = useRef<Promise<Transaction[]> | null>(null);
  const pendingDeleteRef = useRef<PendingDeleteState | null>(null);
  const selectedMonthRef = useRef<string>(selectedMonth);

  useEffect(() => {
    selectedMonthRef.current = selectedMonth;
  }, [selectedMonth]);

  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  // Состояние шторок (Bottom Sheets)
  const [txSheetOpen, setTxSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [obSheetOpen, setObSheetOpen] = useState(false);
  const [editingOb, setEditingOb] = useState<Obligation | null>(null);
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [transferSheetOpen, setTransferSheetOpen] = useState(false);
  const [transferRequest, setTransferRequest] =
    useState<GoalTransferRequest | null>(null);
  const [rolloverSheetOpen, setRolloverSheetOpen] = useState(false);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);

  const loading = loadedMonth !== selectedMonth;

  const anySheetOpen =
    txSheetOpen ||
    obSheetOpen ||
    goalSheetOpen ||
    transferSheetOpen ||
    rolloverSheetOpen ||
    monthPickerOpen ||
    accountSheetOpen;

  const nextMonth = useMemo(
    () => shiftMonthYear(selectedMonth, 1),
    [selectedMonth]
  );

  const nextMonthLabel = useMemo(
    () => formatTargetMonthLabel(selectedMonth, nextMonth),
    [selectedMonth, nextMonth]
  );

  const showToast = useCallback(
    (
      message: string,
      options?: {
        editableTx?: Transaction | null;
        undoAvailable?: boolean;
        isError?: boolean;
      }
    ) => {
      setToast({
        id: Date.now(),
        message,
        editableTx: options?.editableTx ?? null,
        undoAvailable: options?.undoAvailable ?? false,
        isError: options?.isError ?? false,
      });
    },
    []
  );

  // Автоскрытие плашки через 4 секунды
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const fetchMonthsIndex = useCallback(async () => {
    const [txDatesRes, obMonthsRes] = await Promise.all([
      supabase.from('transactions').select('created_at'),
      supabase.from('obligations').select('month_year'),
    ]);

    const nextSet = new Set<string>();
    const txRows =
      (txDatesRes.data as Array<{ created_at: string }> | null) ?? [];
    const obRows =
      (obMonthsRes.data as Array<{ month_year: string }> | null) ?? [];

    for (const row of txRows) {
      if (row.created_at) {
        nextSet.add(getMonthYearFromISO(row.created_at));
      }
    }
    for (const row of obRows) {
      if (row.month_year) {
        nextSet.add(row.month_year);
      }
    }

    return nextSet;
  }, []);

  // Загружаем список всех месяцев, где есть операции или обязательства (для точек в MonthPickerSheet)
  useEffect(() => {
    let active = true;

    async function loadMonthsIndex() {
      const nextSet = await fetchMonthsIndex();
      if (!active) return;
      setStoredMonthsWithData(nextSet);
    }

    void loadMonthsIndex();
    return () => {
      active = false;
    };
  }, [fetchMonthsIndex]);

  const monthsWithData = useMemo(() => {
    const next = new Set(storedMonthsWithData);
    if (loadedMonth === selectedMonth) {
      if (transactions.length > 0 || obligations.length > 0) {
        next.add(selectedMonth);
      } else {
        next.delete(selectedMonth);
      }
    }
    return next;
  }, [
    storedMonthsWithData,
    loadedMonth,
    selectedMonth,
    transactions.length,
    obligations.length,
  ]);

  const applyMonthResults = useCallback(
    (
      month: string,
      results: Awaited<ReturnType<typeof queryMonthData>>
    ) => {
      const {
        txResult,
        obResult,
        nextObCountResult,
        carryoverResult,
        goalsResult,
      } = results;

      if (txResult.error) {
        console.error('Ошибка загрузки transactions:', txResult.error);
        showToast('Не удалось загрузить историю операций', { isError: true });
      } else {
        const normalizedTx = ((txResult.data as Transaction[]) ?? []).map(
          (tx) => ({
            ...tx,
            tags: normalizeTags(tx.tags ?? []),
          })
        );
        setTransactions(normalizedTx);
      }

      if (obResult.error) {
        console.error('Ошибка загрузки obligations:', obResult.error);
        showToast('Не удалось загрузить обязательства', { isError: true });
      } else {
        setObligations((obResult.data as Obligation[]) ?? []);
      }

      if (nextObCountResult.error) {
        console.error(
          'Ошибка проверки обязательств следующего месяца:',
          nextObCountResult.error
        );
        setNextMonthObligationsCount(null);
      } else {
        setNextMonthObligationsCount(nextObCountResult.count ?? 0);
      }

      if (carryoverResult.error) {
        console.error(
          'Ошибка расчёта переходящего остатка:',
          carryoverResult.error
        );
        setCarryoverBalance(0);
      } else {
        setCarryoverBalance(carryoverResult.balance);
      }

      if (goalsResult.error) {
        console.error('Ошибка загрузки goals:', goalsResult.error);
        showToast('Не удалось загрузить цели', { isError: true });
      } else {
        setGoals((goalsResult.data as Goal[]) ?? []);
      }

      setLoadedMonth(month);
    },
    [showToast]
  );

  const fetchMonthData = useCallback(async () => {
    const results = await queryMonthData(selectedMonth);
    applyMonthResults(selectedMonth, results);
  }, [selectedMonth, applyMonthResults]);

  // Отложенное финальное удаление из БД (после 4 сек окна отмены)
  const commitPendingDelete = useCallback(
    async (pending: PendingDeleteState) => {
      const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('id', pending.tx.id);

      if (error) {
        console.error('Ошибка удаления операции:', error);
        triggerHaptic('error');
        if (selectedMonthRef.current === pending.month) {
          setTransactions((prev) =>
            prev.some((item) => item.id === pending.tx.id)
              ? prev
              : [pending.tx, ...prev].sort(
                  (a, b) =>
                    new Date(b.created_at).getTime() -
                    new Date(a.created_at).getTime()
                )
          );
        }
        showToast('Не удалось удалить операцию', { isError: true });
        return;
      }

      // Если удалили оплату обязательства — перезагружаем данные, чтобы подхватить откат триггера БД
      if (pending.tx.obligation_id && selectedMonthRef.current === pending.month) {
        const results = await queryMonthData(pending.month);
        applyMonthResults(pending.month, results);
      }
    },
    [applyMonthResults, showToast]
  );

  const flushPendingDelete = useCallback(() => {
    const pending = pendingDeleteRef.current;
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingDeleteRef.current = null;
    void commitPendingDelete(pending);
  }, [commitPendingDelete]);

  // Фиксируем отложенное удаление при уходе со страницы или смене месяца
  useEffect(() => {
    return () => {
      flushPendingDelete();
    };
  }, [selectedMonth, flushPendingDelete]);

  useEffect(() => {
    let active = true;

    async function load() {
      const results = await queryMonthData(selectedMonth);
      if (!active) return;
      applyMonthResults(selectedMonth, results);
    }

    void load();
    return () => {
      active = false;
    };
  }, [selectedMonth, applyMonthResults]);

  const handlePullRefresh = useCallback(async () => {
    flushPendingDelete();
    const [results, nextMonths] = await Promise.all([
      queryMonthData(selectedMonth),
      fetchMonthsIndex(),
    ]);
    applyMonthResults(selectedMonth, results);
    setStoredMonthsWithData(nextMonths);
  }, [selectedMonth, flushPendingDelete, fetchMonthsIndex, applyMonthResults]);

  const handleDataCleared = useCallback(async () => {
    if (pendingDeleteRef.current) {
      clearTimeout(pendingDeleteRef.current.timer);
      pendingDeleteRef.current = null;
    }

    setTransactions([]);
    setObligations([]);
    setCarryoverBalance(0);
    setNextMonthObligationsCount(0);
    setStoredMonthsWithData(new Set());

    await fetchMonthData();
    showToast('История и обязательства очищены');
  }, [fetchMonthData, showToast]);

  const rolloverDismissed = useMemo(() => {
    if (!isHydrated) return true;
    if (dismissedMonths[selectedMonth]) return true;
    try {
      return (
        window.localStorage.getItem(`dismissed_rollover_${selectedMonth}`) ===
        '1'
      );
    } catch {
      return false;
    }
  }, [isHydrated, dismissedMonths, selectedMonth]);

  const activeGoalsCount = useMemo(
    () => goals.filter((g) => !g.is_archived).length,
    [goals]
  );

  const activeGoalsSaved = useMemo(
    () =>
      Math.round(
        goals
          .filter((g) => !g.is_archived)
          .reduce((acc, g) => acc + (Number(g.saved_amount) || 0), 0) * 100
      ) / 100,
    [goals]
  );

  const existingTags = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      for (const tag of tx.tags ?? []) {
        if (tag) set.add(tag);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ru'));
  }, [transactions]);

  const metrics = useMemo(
    () =>
      calculateMonthMetrics(
        transactions,
        obligations,
        carryoverBalance,
        activeGoalsSaved
      ),
    [transactions, obligations, carryoverBalance, activeGoalsSaved]
  );

  const dailyLimit = useMemo(() => {
    if (loading) return null;
    return calculateDailyLimit(selectedMonth, transactions, metrics.safeToSpend);
  }, [loading, selectedMonth, transactions, metrics.safeToSpend]);

  const heroTone: HeroTone = useMemo(() => {
    if (dailyLimit?.mode === 'today') {
      if (
        dailyLimit.overspentToday > 0 ||
        dailyLimit.isExhausted ||
        metrics.safeToSpend < 0
      ) {
        return 'coral';
      }
      if (
        dailyLimit.dailyBudget > 0 &&
        dailyLimit.todayDiscretionaryExpenses / dailyLimit.dailyBudget >= 0.8
      ) {
        return 'amber';
      }
      return 'emerald';
    }
    return metrics.safeToSpend < 0 ? 'coral' : 'neutral';
  }, [dailyLimit, metrics.safeToSpend]);

  const heroVisual = HERO_TONE_STYLES[heroTone];

  const dailyProgressPct = useMemo(() => {
    if (!dailyLimit || dailyLimit.mode !== 'today') return 0;
    if (dailyLimit.overspentToday > 0 || dailyLimit.isExhausted) return 100;
    if (dailyLimit.dailyBudget <= 0) return 0;
    return Math.min(
      100,
      Math.round(
        (dailyLimit.todayDiscretionaryExpenses / dailyLimit.dailyBudget) * 100
      )
    );
  }, [dailyLimit]);

  const unpaidCount = useMemo(
    () => obligations.filter((o) => !o.is_paid).length,
    [obligations]
  );

  const overdueCount = useMemo(() => {
    if (selectedMonth !== getCurrentMonthYear()) return 0;
    const now = new Date();
    const daysInMonth = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      0
    ).getDate();
    const today = now.getDate();

    return obligations.filter((ob) => {
      if (ob.is_paid) return false;
      const effectiveDueDay = Math.min(Math.max(1, ob.due_day), daysInMonth);
      return effectiveDueDay < today;
    }).length;
  }, [obligations, selectedMonth]);

  const totalObligationsAmount = useMemo(
    () =>
      Math.round(
        obligations.reduce((acc, ob) => acc + (Number(ob.amount) || 0), 0) * 100
      ) / 100,
    [obligations]
  );

  const canRollover =
    selectedMonth === getCurrentMonthYear() && isEndOfMonthWindow();

  const showRolloverBanner =
    !loading &&
    canRollover &&
    obligations.length > 0 &&
    nextMonthObligationsCount === 0 &&
    !rolloverDismissed;

  const handleDismissRolloverBanner = () => {
    try {
      window.localStorage.setItem(`dismissed_rollover_${selectedMonth}`, '1');
    } catch {
      // Игнорируем ошибку доступа к localStorage (например, приватный режим)
    }
    setDismissedMonths((prev) => ({ ...prev, [selectedMonth]: true }));
  };

  const handleRolledOver = async ({
    insertedTitles,
    skippedCount,
    targetLabel,
  }: RolloverResult) => {
    if (insertedTitles.length > 0) {
      setStoredMonthsWithData((prev) => {
        const next = new Set(prev);
        next.add(nextMonth);
        return next;
      });
    }

    await fetchMonthData();
    triggerHaptic('success');

    if (insertedTitles.length === 0) {
      showToast(`Все выбранные платежи уже есть в «${targetLabel}»`);
      return;
    }

    const titlesPreview =
      insertedTitles.length <= 2
        ? insertedTitles.join(', ')
        : `${insertedTitles.slice(0, 2).join(', ')} и ещё ${insertedTitles.length - 2}`;

    if (skippedCount > 0) {
      showToast(
        `Перенесено: ${titlesPreview} (пропущено дублей: ${skippedCount})`
      );
    } else {
      showToast(`Перенесено на ${targetLabel}: ${titlesPreview}`);
    }
  };

  // Быстрый повтор операции на сегодня (по свайпу влево)
  const handleRepeatTransaction = useCallback(
    async (tx: Transaction) => {
      const nowISO = new Date().toISOString();
      const targetMonth = getMonthYearFromISO(nowISO);
      const matchesCurrentMonth = targetMonth === selectedMonth;

      const rowToInsert = {
        type: tx.type,
        amount: Number(tx.amount),
        category: tx.category,
        title: tx.title,
        raw_input: null,
        input_method: 'text' as InputMethod,
        obligation_id: null,
        tags: normalizeTags(tx.tags ?? []),
        created_at: nowISO,
      };

      const tempItem: Transaction = {
        ...rowToInsert,
        id: `temp-repeat-${Date.now()}`,
      };

      if (matchesCurrentMonth) {
        setTransactions((prev) =>
          [tempItem, ...prev].sort(
            (a, b) =>
              new Date(b.created_at).getTime() -
              new Date(a.created_at).getTime()
          )
        );
      }

      showToast(
        matchesCurrentMonth
          ? `Повторено: ${tx.title} • ${tx.type === 'income' ? '+' : '−'}${formatRub(tx.amount)}`
          : `Повторено на сегодня: ${tx.title}`,
        { editableTx: tempItem }
      );

      const savePromise = (async (): Promise<Transaction[]> => {
        const { data: insertedRow, error } = await supabase
          .from('transactions')
          .insert(rowToInsert)
          .select('*')
          .single();

        if (error || !insertedRow) {
          throw error ?? new Error('Не удалось повторить операцию');
        }

        const saved: Transaction = {
          ...(insertedRow as Transaction),
          tags: normalizeTags((insertedRow as Transaction).tags ?? []),
        };

        setStoredMonthsWithData((prev) => {
          const next = new Set(prev);
          next.add(targetMonth);
          return next;
        });

        if (matchesCurrentMonth) {
          setTransactions((prev) =>
            [saved, ...prev.filter((item) => item.id !== tempItem.id)].sort(
              (a, b) =>
                new Date(b.created_at).getTime() -
                new Date(a.created_at).getTime()
            )
          );
        }

        setToast((current) =>
          current && current.editableTx?.id === tempItem.id
            ? { ...current, editableTx: saved }
            : current
        );

        return [saved];
      })();

      pendingSaveRef.current = savePromise;

      savePromise.catch((err) => {
        console.error('Ошибка повтора операции:', err);
        if (matchesCurrentMonth) {
          setTransactions((prev) =>
            prev.filter((item) => item.id !== tempItem.id)
          );
        }
        triggerHaptic('error');
        showToast('Не удалось повторить операцию', { isError: true });
      });
    },
    [selectedMonth, showToast]
  );

  // Быстрое удаление по свайпу влево с отменой за 4 секунды в Toast
  const handleSoftDeleteTransaction = useCallback(
    (tx: Transaction) => {
      if (tx.id.startsWith('temp-')) return;

      flushPendingDelete();
      triggerHaptic('light');

      setTransactions((prev) => prev.filter((item) => item.id !== tx.id));

      const month = selectedMonth;
      const timer = setTimeout(() => {
        const current = pendingDeleteRef.current;
        if (current && current.tx.id === tx.id) {
          pendingDeleteRef.current = null;
          void commitPendingDelete(current);
        }
      }, UNDO_DELETE_DELAY_MS);

      pendingDeleteRef.current = { tx, month, timer };
      showToast(`Удалено: ${tx.title}`, { undoAvailable: true });
    },
    [selectedMonth, flushPendingDelete, commitPendingDelete, showToast]
  );

  const handleUndoDelete = useCallback(() => {
    const pending = pendingDeleteRef.current;
    if (!pending) return;

    clearTimeout(pending.timer);
    pendingDeleteRef.current = null;

    if (selectedMonthRef.current === pending.month) {
      setTransactions((prev) =>
        prev.some((item) => item.id === pending.tx.id)
          ? prev
          : [pending.tx, ...prev].sort(
              (a, b) =>
                new Date(b.created_at).getTime() -
                new Date(a.created_at).getTime()
            )
      );
    }

    showToast(`Возвращено: ${pending.tx.title}`);
  }, [showToast]);

  // ИИ-парсинг (голос или текст) + оптимистичное сохранение с #тегами
  const parseAndSaveWithAI = useCallback(
    async (payload: { audio?: Blob; text?: string }): Promise<boolean> => {
      try {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          triggerHaptic('error');
          showToast('Нет подключения к интернету', { isError: true });
          return false;
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.access_token) {
          showToast('Сессия истекла. Войдите заново.', { isError: true });
          return false;
        }

        const method: InputMethod = payload.audio ? 'voice' : 'text';
        const referenceDate = toDateInputValue(
          getReferenceDateForMonth(selectedMonth)
        );
        const ext = payload.audio?.type.includes('mp4') ? 'm4a' : 'webm';

        const buildFormData = () => {
          const fd = new FormData();
          if (payload.audio) {
            fd.append('audio', payload.audio, `recording.${ext}`);
          } else if (payload.text) {
            fd.append('text', payload.text);
          }
          fd.append('currentDate', referenceDate);
          return fd;
        };

        const response = await postParseWithRetry(
          session.access_token,
          buildFormData
        );

        const rawResponseText = await response.text();
        let data: ParseApiResponse | null = null;
        if (rawResponseText) {
          try {
            data = JSON.parse(rawResponseText) as ParseApiResponse;
          } catch {
            data = null;
          }
        }

        if (!data) {
          triggerHaptic('error');
          const fallbackMsg =
            response.status === 504
              ? 'Сервер не успел ответить за 60 сек. Попробуйте ещё раз.'
              : `Ошибка шлюза (${response.status}). Попробуйте ещё раз.`;
          showToast(fallbackMsg, { isError: true });
          return false;
        }

        if (!response.ok || data.error || !data.transactions?.length) {
          triggerHaptic('error');
          showToast(data.error || 'Не удалось распознать операцию', {
            isError: true,
          });
          return false;
        }

        const rawInput = data.transcript || payload.text || null;
        const rowsToInsert = data.transactions.map((item) => ({
          type: item.type,
          amount: Number(item.amount),
          category: item.category,
          title: item.title,
          raw_input: rawInput,
          input_method: method,
          obligation_id: null,
          tags: normalizeTags(item.tags ?? []),
          created_at: getISOFromDateOffset(
            item.date_offset_days,
            selectedMonth
          ),
        }));

        const tempPrefix = `temp-${Date.now()}`;
        const optimisticItems: Transaction[] = rowsToInsert.map((row, idx) => ({
          ...row,
          id: `${tempPrefix}-${idx}`,
        }));

        const firstMonth = getMonthYearFromISO(optimisticItems[0].created_at);
        const matchesCurrentMonth = firstMonth === selectedMonth;

        if (matchesCurrentMonth) {
          setTransactions((prev) =>
            [...optimisticItems, ...prev].sort(
              (a, b) =>
                new Date(b.created_at).getTime() -
                new Date(a.created_at).getTime()
            )
          );
          setActiveTab('history');
        }

        triggerHaptic('success');

        const firstItem = optimisticItems[0];
        const summaryText =
          optimisticItems.length === 1
            ? `${firstItem.title} • ${firstItem.type === 'income' ? '+' : '−'}${formatRub(firstItem.amount)}`
            : `Добавлено операций: ${optimisticItems.length} (${formatRub(
                optimisticItems.reduce((acc, t) => acc + t.amount, 0)
              )})`;

        showToast(summaryText, { editableTx: firstItem });

        const savePromise = (async (): Promise<Transaction[]> => {
          const { data: insertedRows, error: insertError } = await supabase
            .from('transactions')
            .insert(rowsToInsert)
            .select('*');

          if (insertError || !insertedRows) {
            throw insertError ?? new Error('Не удалось сохранить в базу');
          }

          const saved = (insertedRows as Transaction[]).map((row) => ({
            ...row,
            tags: normalizeTags(row.tags ?? []),
          }));

          setStoredMonthsWithData((prev) => {
            const next = new Set(prev);
            for (const row of saved) {
              next.add(getMonthYearFromISO(row.created_at));
            }
            return next;
          });

          if (matchesCurrentMonth) {
            const tempIds = new Set(optimisticItems.map((t) => t.id));
            setTransactions((prev) =>
              [...saved, ...prev.filter((t) => !tempIds.has(t.id))].sort(
                (a, b) =>
                  new Date(b.created_at).getTime() -
                  new Date(a.created_at).getTime()
              )
            );
          } else {
            setSelectedMonth(firstMonth);
            setActiveTab('history');
          }

          setToast((current) =>
            current && current.editableTx?.id === firstItem.id
              ? { ...current, editableTx: saved[0] }
              : current
          );

          return saved;
        })();

        pendingSaveRef.current = savePromise;

        savePromise.catch((err) => {
          console.error('Ошибка сохранения ИИ-операции:', err);
          if (matchesCurrentMonth) {
            const tempIds = new Set(optimisticItems.map((t) => t.id));
            setTransactions((prev) => prev.filter((t) => !tempIds.has(t.id)));
          }
          triggerHaptic('error');
          showToast('Не удалось сохранить операцию в базу', { isError: true });
        });

        return true;
      } catch (err) {
        console.error('Ошибка запроса /api/parse:', err);
        triggerHaptic('error');
        showToast('Обрыв связи с сервером (проверьте сеть/VPN). Повторите.', {
          isError: true,
        });
        return false;
      }
    },
    [selectedMonth, showToast]
  );

  // Подключаем хук записи голоса
  const handleVoiceAudioReady = useCallback(
    async (audioBlob: Blob) => {
      setIsParsingVoice(true);
      await parseAndSaveWithAI({ audio: audioBlob });
      setIsParsingVoice(false);
    },
    [parseAndSaveWithAI]
  );

  const {
    isRecording,
    recordingSeconds,
    audioLevels,
    toggleRecording,
    cancelRecording,
  } = useVoiceRecorder({
    disabled: isParsingVoice,
    onAudioReady: handleVoiceAudioReady,
    onError: (msg) => showToast(msg, { isError: true }),
    onCancel: () => showToast('Запись отменена'),
  });

  // Pull-to-refresh на главном экране
  const { pullDistance, progress, isReadyToRefresh, isRefreshing } =
    usePullToRefresh({
      disabled: anySheetOpen || isRecording || isParsingVoice,
      onRefresh: handlePullRefresh,
    });

  // Атомарная оплата обязательства
  const handlePayObligation = async (ob: Obligation) => {
    if (ob.is_paid || payingId) return;
    setPayingId(ob.id);

    try {
      const paymentTime = getPaymentTimestampForMonth(
        ob.month_year,
        ob.due_day
      );

      const { data: insertedTx, error: txError } = await supabase
        .from('transactions')
        .insert({
          type: 'expense',
          amount: Number(ob.amount),
          category: ob.category,
          title: ob.title,
          raw_input: null,
          input_method: 'obligation',
          obligation_id: ob.id,
          tags: [],
          created_at: paymentTime,
        })
        .select('id')
        .single();

      if (txError || !insertedTx) {
        throw txError ?? new Error('Не удалось создать транзакцию');
      }

      const { error: obError } = await supabase
        .from('obligations')
        .update({
          is_paid: true,
          paid_at: new Date().toISOString(),
        })
        .eq('id', ob.id);

      if (obError) {
        await supabase.from('transactions').delete().eq('id', insertedTx.id);
        throw obError;
      }

      triggerHaptic('success');
      showToast(`Оплачено: ${ob.title}`);
      await fetchMonthData();
    } catch (err) {
      console.error(err);
      triggerHaptic('error');
      showToast('Ошибка при оплате обязательства', { isError: true });
    } finally {
      setPayingId(null);
    }
  };

  const openNewTransaction = () => {
    setEditingTx(null);
    setTxSheetOpen(true);
  };

  const openEditTransaction = (tx: Transaction) => {
    setEditingTx(tx);
    setTxSheetOpen(true);
  };

  const openNewObligation = () => {
    setEditingOb(null);
    setObSheetOpen(true);
  };

  const openEditObligation = (ob: Obligation) => {
    setEditingOb(ob);
    setObSheetOpen(true);
  };

  const openNewGoal = () => {
    setEditingGoal(null);
    setGoalSheetOpen(true);
  };

  const openEditGoal = (goal: Goal) => {
    setEditingGoal(goal);
    setGoalSheetOpen(true);
  };

  const openTransferGoal = (goal: Goal, mode: 'deposit' | 'withdraw') => {
    setTransferRequest({ goal, mode });
    setTransferSheetOpen(true);
  };

  const handleGoalMutation = async (message?: string) => {
    await fetchMonthData();
    if (message) {
      showToast(message);
    }
  };

  const handleFixFromToast = async () => {
    const target = toast?.editableTx;
    if (!target) return;

    setToast(null);

    if (target.id.startsWith('temp-') && pendingSaveRef.current) {
      try {
        const savedRows = await pendingSaveRef.current;
        if (savedRows[0]) {
          openEditTransaction(savedRows[0]);
        }
      } catch {
        // Ошибка уже обработана
      }
      return;
    }

    openEditTransaction(target);
  };

  const handleSignOut = async () => {
    flushPendingDelete();
    await supabase.auth.signOut();
  };

  // Подпись для вкладки «Обязательства»
  const obligationsTabStatus = useMemo(() => {
    if (loading) {
      return { label: 'Предстоящие', className: 'text-[#71717A]' };
    }
    if (overdueCount > 0) {
      return {
        label: `Просрочено · ${overdueCount}`,
        className: 'text-[#DC2626] font-medium',
      };
    }
    if (unpaidCount > 0) {
      return {
        label: `К оплате · ${unpaidCount}`,
        className: 'text-[#C2410C] font-medium',
      };
    }
    if (obligations.length > 0) {
      return {
        label: 'Все оплачены',
        className: 'text-[#2E6F40] font-medium',
      };
    }
    return { label: 'Предстоящие', className: 'text-[#71717A]' };
  }, [loading, overdueCount, unpaidCount, obligations.length]);

  const showPullIndicator = pullDistance > 4 || isRefreshing;

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#18181B]">
      <div className="max-w-md mx-auto min-h-screen flex flex-col px-4 pt-3 pb-28">
        {/* Аккуратный индикатор Pull-to-refresh */}
        <div
          aria-hidden={!showPullIndicator}
          style={{
            height: `${showPullIndicator ? Math.max(pullDistance, isRefreshing ? 44 : 0) : 0}px`,
          }}
          className={`overflow-hidden flex items-center justify-center ${
            pullDistance > 0 && !isRefreshing
              ? 'transition-none'
              : 'transition-[height] duration-250 ease-out'
          }`}
        >
          <div
            style={{ opacity: isRefreshing ? 1 : Math.min(1, progress * 1.2) }}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FFFFFF] border border-[#E8E5DC] text-xs font-medium text-[#71717A]"
          >
            <RefreshCw
              style={{
                transform: isRefreshing
                  ? undefined
                  : `rotate(${Math.round(progress * 270)}deg)`,
              }}
              className={`w-3.5 h-3.5 text-[#18181B] ${
                isRefreshing ? 'animate-spin' : ''
              }`}
            />
            <span>
              {isRefreshing
                ? 'Обновляем...'
                : isReadyToRefresh
                  ? 'Отпустите для обновления'
                  : 'Потяните, чтобы обновить'}
            </span>
          </div>
        </div>

        {/* Единая шапка с сегментированным переключателем */}
        <div className="mb-3">
          <AppHeader
            analyticsHref={`/analytics?month=${selectedMonth}`}
            rightSlot={
              <button
                type="button"
                onClick={() => setAccountSheetOpen(true)}
                title={`Настройки аккаунта (${userEmail})`}
                aria-label={`Настройки аккаунта (${userEmail})`}
                className="p-2 rounded-xl text-[#71717A] hover:bg-[#EAE8E1]/80 hover:text-[#18181B] transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            }
          />
        </div>

        {/* Переключатель месяцев с открытием шторки по тапу на заголовок */}
        <div className="flex items-center justify-between px-1 mb-2.5">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthYear(m, -1))}
            aria-label="Предыдущий месяц"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#71717A] hover:bg-[#EAE8E1] hover:text-[#18181B] active:scale-95 transition-all cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setMonthPickerOpen(true)}
            aria-label="Выбрать месяц"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[15px] font-semibold tracking-tight text-[#18181B] hover:bg-[#EAE8E1]/70 active:scale-[0.98] transition-all select-none cursor-pointer"
          >
            <span>{formatMonthYearRu(selectedMonth)}</span>
            <ChevronDown className="w-4 h-4 text-[#71717A]" />
          </button>

          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthYear(m, 1))}
            aria-label="Следующий месяц"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#71717A] hover:bg-[#EAE8E1] hover:text-[#18181B] active:scale-95 transition-all cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Умная плашка переноса обязательств в конце месяца */}
        {showRolloverBanner && (
          <div className="bg-[#FFFFFF] border border-[#E6E3DA] rounded-2xl p-3.5 mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-2">
              <p className="text-xs leading-relaxed text-[#18181B]">
                <span className="font-semibold">Конец месяца:</span> перенести
                постоянные платежи (
                <span className="tabular-nums font-medium">
                  {obligations.length} шт.
                </span>{' '}
                на{' '}
                <AmountText
                  amount={totalObligationsAmount}
                  sign="none"
                  className="font-medium"
                />
                ) на {nextMonthLabel}?
              </p>

              <button
                type="button"
                onClick={() => setRolloverSheetOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-[#18181B] text-[#FFFFFF] text-xs font-medium hover:bg-[#18181B]/90 transition-colors cursor-pointer"
              >
                Перенести
              </button>
            </div>

            <button
              type="button"
              onClick={handleDismissRolloverBanner}
              aria-label="Скрыть напоминание"
              className="p-1 rounded-lg text-[#71717A] hover:bg-[#F7F6F2] hover:text-[#18181B] transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Главная графитовая карточка капитала + 3 раздельные плашки сводки */}
        <div className="space-y-2.5 mb-4">
          <section className="relative overflow-hidden bg-gradient-to-br from-[#232327] via-[#18181B] to-[#131316] text-[#FAF9F6] rounded-3xl px-5 py-3.5 shadow-sm shadow-black/10 border border-white/[0.06]">
            {/* Мягкое адаптивное свечение в правом верхнем углу */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 transition-opacity duration-500"
              style={{ backgroundImage: heroVisual.glow }}
            />

            <div className="relative">
              {/* Верхняя строка: заголовок + адаптивная капсула статуса дня */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-[0.07em] text-[#A1A1AA]">
                  Свободно до конца месяца
                </span>

                {dailyLimit?.mode === 'today' && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium shrink-0 transition-colors duration-300 ${heroVisual.pillClass}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${heroVisual.dotClass}`}
                    />
                    {dailyLimit.overspentToday > 0 ? (
                      <span className="inline-flex items-baseline gap-1">
                        <span>Перерасход</span>
                        <AmountText
                          amount={dailyLimit.overspentToday}
                          sign="none"
                          className="font-semibold"
                        />
                      </span>
                    ) : dailyLimit.isExhausted ? (
                      <span>Лимит исчерпан</span>
                    ) : dailyLimit.todayDiscretionaryExpenses === 0 ? (
                      <span>В лимите</span>
                    ) : (
                      <span className="inline-flex items-baseline gap-1">
                        <span>Осталось</span>
                        <AmountText
                          amount={dailyLimit.leftToday}
                          sign="none"
                          className="font-semibold"
                        />
                      </span>
                    )}
                  </span>
                )}
              </div>

              {/* Главная сумма с плавной анимацией цифр (тап переключает приватный режим) */}
              <button
                type="button"
                onClick={togglePrivacy}
                aria-pressed={isPrivate}
                title={
                  isPrivate
                    ? 'Нажмите, чтобы показать суммы'
                    : 'Нажмите, чтобы скрыть суммы'
                }
                aria-label={isPrivate ? 'Показать суммы' : 'Скрыть суммы'}
                className={`block text-left text-[36px] leading-none font-bold tracking-[-0.025em] mt-1.5 rounded-xl -mx-1 px-1 active:opacity-80 transition-colors duration-300 cursor-pointer ${
                  metrics.safeToSpend < 0 ? 'text-[#FCA5A5]' : 'text-[#FAF9F6]'
                }`}
              >
                <AnimatedAmountText
                  amount={metrics.safeToSpend}
                  sign="auto"
                  currencyClassName="opacity-45 font-medium"
                />
              </button>

              {/* Ритм месяца */}
              {dailyLimit?.mode === 'today' && (
                <p className="mt-1.5 text-xs text-[#A1A1AA]">
                  {pluralizeRemainingVerbRu(dailyLimit.remainingDaysInclusive)}{' '}
                  <span className="tabular-nums font-medium text-[#D4D4D8]">
                    {dailyLimit.remainingDaysInclusive}{' '}
                    {pluralizeDaysRu(dailyLimit.remainingDaysInclusive)}
                  </span>
                  <span className="mx-1.5 opacity-45">·</span>
                  <AmountText
                    amount={dailyLimit.dailyBudget}
                    sign="none"
                    className="font-medium text-[#D4D4D8]"
                  />{' '}
                  в день
                </p>
              )}

              {/* Компактный нижний блок: траты сегодня и тонкий индикатор */}
              {dailyLimit && (
                <div className="mt-3 pt-2.5 border-t border-white/[0.08]">
                  {dailyLimit.mode === 'today' ? (
                    <>
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-[#A1A1AA]">Сегодня</span>
                        <div className="shrink-0 flex items-baseline gap-1 tabular-nums">
                          <AmountText
                            amount={dailyLimit.todayDiscretionaryExpenses}
                            sign="none"
                            className={`font-semibold ${heroVisual.spentClass}`}
                          />
                          <span className="text-[#71717A]">/</span>
                          <AmountText
                            amount={dailyLimit.dailyBudget}
                            sign="none"
                            className="font-medium text-[#A1A1AA]"
                          />
                        </div>
                      </div>

                      <div className="mt-1.5 h-[3px] w-full rounded-full bg-white/[0.08] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${heroVisual.barClass}`}
                          style={{ width: `${dailyProgressPct}%` }}
                        />
                      </div>
                    </>
                  ) : (
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-[#A1A1AA]">Средний расход</span>
                      <span className="text-[#A1A1AA] shrink-0">
                        <AmountText
                          amount={dailyLimit.averageDailyExpense}
                          sign="none"
                          className="font-semibold text-[#FAF9F6]"
                        />{' '}
                        / день
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Три карточки показателей с разным визуальным весом */}
          <section className="grid grid-cols-3 gap-2">
            {/* Баланс — нейтральная опорная карточка */}
            <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl px-2.5 sm:px-3 py-2.5 min-w-0 flex flex-col justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-5 h-5 rounded-md bg-[#F4F2EC] text-[#57534E] flex items-center justify-center shrink-0">
                  <Wallet className="w-3 h-3" />
                </span>
                <span className="text-[11px] font-medium text-[#71717A] truncate">
                  Баланс
                </span>
              </div>
              <AmountText
                amount={metrics.balance}
                sign="auto"
                className={`text-[15px] font-semibold leading-tight block truncate ${
                  metrics.balance < 0 ? 'text-[#DC2626]' : 'text-[#18181B]'
                }`}
              />
            </div>

            {/* Доходы — деликатный зелёный акцент */}
            <div className="relative overflow-hidden bg-[#FFFFFF] border border-[#DCEADF] rounded-2xl px-2.5 sm:px-3 py-2.5 min-w-0 flex flex-col justify-between gap-1.5">
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[2px] bg-[#2E6F40]/45"
              />
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-5 h-5 rounded-md bg-[#E7F0E9] text-[#2E6F40] flex items-center justify-center shrink-0">
                  <ArrowDownLeft className="w-3 h-3" />
                </span>
                <span className="text-[11px] font-medium text-[#71717A] truncate">
                  Доходы
                </span>
              </div>
              <AmountText
                amount={metrics.income}
                sign={metrics.income > 0 ? 'plus' : 'none'}
                className="text-[15px] font-semibold leading-tight text-[#2E6F40] block truncate"
              />
            </div>

            {/* Расходы — деликатный терракотовый акцент */}
            <div className="relative overflow-hidden bg-[#FFFFFF] border border-[#EFE0D7] rounded-2xl px-2.5 sm:px-3 py-2.5 min-w-0 flex flex-col justify-between gap-1.5">
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[2px] bg-[#C2410C]/45"
              />
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-5 h-5 rounded-md bg-[#F7EBE3] text-[#C2410C] flex items-center justify-center shrink-0">
                  <ArrowUpRight className="w-3 h-3" />
                </span>
                <span className="text-[11px] font-medium text-[#71717A] truncate">
                  Расходы
                </span>
              </div>
              <AmountText
                amount={metrics.expense}
                sign={metrics.expense > 0 ? 'minus' : 'none'}
                className="text-[15px] font-semibold leading-tight text-[#C2410C] block truncate"
              />
            </div>
          </section>

          {/* Прозрачная строка переходящего остатка */}
          {!loading && metrics.carryover !== 0 && (
            <div className="px-3.5 py-2 rounded-xl bg-[#EFECE4]/70 border border-[#E6E3DA] flex items-center justify-between gap-2 text-[11px] text-[#71717A]">
              <span>Перенесено с прошлых месяцев</span>
              <AmountText
                amount={metrics.carryover}
                sign={metrics.carryover > 0 ? 'plus' : 'auto'}
                className={`font-semibold ${
                  metrics.carryover > 0 ? 'text-[#2E6F40]' : 'text-[#DC2626]'
                }`}
              />
            </div>
          )}
        </div>

        {/* Переключатель трёх вкладок: История | Обязательства | Цели */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#EAE8E1] rounded-2xl mb-4">
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`py-2 px-2 rounded-xl text-center transition-colors cursor-pointer ${
              activeTab === 'history'
                ? 'bg-[#FFFFFF] text-[#18181B]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <span className="block text-[12px] sm:text-[13px] font-medium leading-tight truncate">
              История
            </span>
            <span className="block text-[10px] sm:text-[11px] text-[#71717A] mt-0.5 tabular-nums truncate">
              {loading
                ? 'Операции'
                : transactions.length > 0
                  ? `${transactions.length} шт.`
                  : 'Пусто'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('obligations')}
            className={`py-2 px-2 rounded-xl text-center transition-colors cursor-pointer ${
              activeTab === 'obligations'
                ? 'bg-[#FFFFFF] text-[#18181B]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <span className="block text-[12px] sm:text-[13px] font-medium leading-tight truncate">
              Обязательства
            </span>
            <span
              className={`block text-[10px] sm:text-[11px] mt-0.5 tabular-nums truncate ${obligationsTabStatus.className}`}
            >
              {obligationsTabStatus.label}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('goals')}
            className={`py-2 px-2 rounded-xl text-center transition-colors cursor-pointer ${
              activeTab === 'goals'
                ? 'bg-[#FFFFFF] text-[#18181B]'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <span className="block text-[12px] sm:text-[13px] font-medium leading-tight truncate">
              Цели
            </span>
            <span className="block text-[10px] sm:text-[11px] mt-0.5 tabular-nums truncate">
              {loading ? (
                <span className="text-[#71717A]">Копилки</span>
              ) : activeGoalsSaved > 0 ? (
                <AmountText
                  amount={activeGoalsSaved}
                  sign="none"
                  className="text-[#2E6F40] font-medium"
                />
              ) : activeGoalsCount > 0 ? (
                <span className="text-[#71717A]">{activeGoalsCount} шт.</span>
              ) : (
                <span className="text-[#71717A]">Копилки</span>
              )}
            </span>
          </button>
        </div>

        {/* Контент активной вкладки с мягким переходом */}
        <main className="flex-1">
          {loading ? (
            activeTab === 'history' ? (
              <HistorySkeleton />
            ) : activeTab === 'obligations' ? (
              <ObligationsSkeleton />
            ) : (
              <GoalsSkeleton />
            )
          ) : (
            <div key={activeTab} className="animate-tab-enter">
              {activeTab === 'history' ? (
                <HistoryList
                  transactions={transactions}
                  onEditTransaction={openEditTransaction}
                  onRepeatTransaction={handleRepeatTransaction}
                  onDeleteTransaction={handleSoftDeleteTransaction}
                />
              ) : activeTab === 'obligations' ? (
                <ObligationsList
                  selectedMonth={selectedMonth}
                  nextMonthLabel={nextMonthLabel}
                  canRollover={canRollover}
                  obligations={obligations}
                  payingId={payingId}
                  onAddObligation={openNewObligation}
                  onEditObligation={openEditObligation}
                  onPayObligation={handlePayObligation}
                  onOpenRollover={() => setRolloverSheetOpen(true)}
                />
              ) : (
                <GoalsList
                  goals={goals}
                  onAddGoal={openNewGoal}
                  onEditGoal={openEditGoal}
                  onTransferGoal={openTransferGoal}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {/* Нижний док, индикатор записи и Toast */}
      <BottomDock
        isRecording={isRecording}
        recordingSeconds={recordingSeconds}
        audioLevels={audioLevels}
        isParsingVoice={isParsingVoice}
        toast={toast}
        onToggleRecording={toggleRecording}
        onCancelRecording={cancelRecording}
        onOpenManualInput={openNewTransaction}
        onFixFromToast={handleFixFromToast}
        onUndoFromToast={handleUndoDelete}
      />

      {/* Шторки ввода, редактирования, целей, переноса, выбора месяца и аккаунта */}
      <TransactionSheet
        isOpen={txSheetOpen}
        onClose={() => setTxSheetOpen(false)}
        onSaved={fetchMonthData}
        onAiTextSubmit={(text) => parseAndSaveWithAI({ text })}
        selectedMonth={selectedMonth}
        transactionToEdit={editingTx}
        existingTags={existingTags}
      />

      <ObligationSheet
        isOpen={obSheetOpen}
        onClose={() => setObSheetOpen(false)}
        onSaved={fetchMonthData}
        selectedMonth={selectedMonth}
        obligationToEdit={editingOb}
      />

      <GoalSheet
        isOpen={goalSheetOpen}
        onClose={() => setGoalSheetOpen(false)}
        onSaved={handleGoalMutation}
        goalToEdit={editingGoal}
      />

      <GoalTransferSheet
        isOpen={transferSheetOpen}
        onClose={() => setTransferSheetOpen(false)}
        transfer={transferRequest}
        safeToSpend={metrics.safeToSpend}
        onCompleted={handleGoalMutation}
      />

      <RolloverObligationsSheet
        isOpen={rolloverSheetOpen}
        onClose={() => setRolloverSheetOpen(false)}
        sourceMonth={selectedMonth}
        targetMonth={nextMonth}
        obligations={obligations}
        onRolledOver={handleRolledOver}
      />

      <MonthPickerSheet
        isOpen={monthPickerOpen}
        onClose={() => setMonthPickerOpen(false)}
        selectedMonth={selectedMonth}
        monthsWithData={monthsWithData}
        onSelectMonth={(month) => setSelectedMonth(month)}
      />

      <AccountSheet
        isOpen={accountSheetOpen}
        onClose={() => setAccountSheetOpen(false)}
        userEmail={userEmail}
        onSignOut={handleSignOut}
        onDataCleared={handleDataCleared}
      />
    </div>
  );
}