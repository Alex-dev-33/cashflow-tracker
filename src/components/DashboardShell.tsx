'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, LogOut, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type {
  Category,
  InputMethod,
  Obligation,
  Transaction,
  TransactionType,
} from '@/types/database';
import {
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
import { triggerHaptic } from '@/lib/haptics';
import { usePrivacy } from '@/context/PrivacyContext';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { AppHeader } from '@/components/AppHeader';
import { AmountText } from '@/components/AmountText';
import { HistorySkeleton, ObligationsSkeleton } from '@/components/Skeletons';
import { HistoryList } from '@/components/HistoryList';
import { ObligationsList } from '@/components/ObligationsList';
import { BottomDock, type ToastState } from '@/components/BottomDock';
import { TransactionSheet } from '@/components/TransactionSheet';
import { ObligationSheet } from '@/components/ObligationSheet';
import { MonthPickerSheet } from '@/components/MonthPickerSheet';
import {
  RolloverObligationsSheet,
  type RolloverResult,
} from '@/components/RolloverObligationsSheet';

type ActiveTab = 'history' | 'obligations';

interface DashboardShellProps {
  userEmail: string;
}

interface ParsedTransactionDTO {
  type: TransactionType;
  amount: number;
  category: Category;
  title: string;
  date_offset_days: number;
}

interface ParseApiResponse {
  transactions: ParsedTransactionDTO[];
  transcript: string | null;
  error: string | null;
}

const emptySubscribe = () => () => {};

async function queryMonthData(month: string) {
  const { startISO, endISO } = getMonthBoundsISO(month);
  const targetNextMonth = shiftMonthYear(month, 1);

  const [txResult, obResult, nextObCountResult] = await Promise.all([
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
  ]);

  return { txResult, obResult, nextObCountResult };
}

export function DashboardShell({ userEmail }: DashboardShellProps) {
  const { isPrivate, togglePrivacy } = usePrivacy();

  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getCurrentMonthYear()
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('history');

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [obligations, setObligations] = useState<Obligation[]>([]);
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
  const [rolloverSheetOpen, setRolloverSheetOpen] = useState(false);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);

  const loading = loadedMonth !== selectedMonth;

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
      options?: { editableTx?: Transaction | null; isError?: boolean }
    ) => {
      setToast({
        id: Date.now(),
        message,
        editableTx: options?.editableTx ?? null,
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

  // Загружаем список всех месяцев, где есть операции или обязательства (для точек в MonthPickerSheet)
  useEffect(() => {
    let active = true;

    async function loadMonthsIndex() {
      const [txDatesRes, obMonthsRes] = await Promise.all([
        supabase.from('transactions').select('created_at'),
        supabase.from('obligations').select('month_year'),
      ]);

      if (!active) return;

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

      setStoredMonthsWithData(nextSet);
    }

    void loadMonthsIndex();
    return () => {
      active = false;
    };
  }, []);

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
      const { txResult, obResult, nextObCountResult } = results;

      if (txResult.error) {
        console.error('Ошибка загрузки transactions:', txResult.error);
        showToast('Не удалось загрузить историю операций', { isError: true });
      } else {
        setTransactions((txResult.data as Transaction[]) ?? []);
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

      setLoadedMonth(month);
    },
    [showToast]
  );

  const fetchMonthData = useCallback(async () => {
    const results = await queryMonthData(selectedMonth);
    applyMonthResults(selectedMonth, results);
  }, [selectedMonth, applyMonthResults]);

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

  const metrics = useMemo(
    () => calculateMonthMetrics(transactions, obligations),
    [transactions, obligations]
  );

  const unpaidCount = useMemo(
    () => obligations.filter((o) => !o.is_paid).length,
    [obligations]
  );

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

  // ИИ-парсинг (голос или текст) + оптимистичное сохранение
  const parseAndSaveWithAI = useCallback(
    async (payload: { audio?: Blob; text?: string }): Promise<boolean> => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.access_token) {
          showToast('Сессия истекла. Войдите заново.', { isError: true });
          return false;
        }

        const formData = new FormData();
        const method: InputMethod = payload.audio ? 'voice' : 'text';

        if (payload.audio) {
          const ext = payload.audio.type.includes('mp4') ? 'm4a' : 'webm';
          formData.append('audio', payload.audio, `recording.${ext}`);
        } else if (payload.text) {
          formData.append('text', payload.text);
        }

        formData.append(
          'currentDate',
          toDateInputValue(getReferenceDateForMonth(selectedMonth))
        );

        const response = await fetch('/api/parse', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          body: formData,
        });

        const data = (await response.json()) as ParseApiResponse;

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

          const saved = insertedRows as Transaction[];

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
        showToast('Нет связи с сервером распознавания', { isError: true });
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
    await supabase.auth.signOut();
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#18181B]">
      <div className="max-w-md mx-auto min-h-screen flex flex-col px-4 pt-3 pb-28">
        {/* Единая шапка с сегментированным переключателем */}
        <div className="mb-4">
          <AppHeader
            analyticsHref={`/analytics?month=${selectedMonth}`}
            rightSlot={
              <button
                type="button"
                onClick={handleSignOut}
                title={`Выйти (${userEmail})`}
                aria-label={`Выйти (${userEmail})`}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#71717A] hover:bg-[#EAE8E1]/80 hover:text-[#18181B] transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Выйти</span>
              </button>
            }
          />
        </div>

        {/* Переключатель месяцев с открытием шторки по тапу на заголовок */}
        <div className="flex items-center justify-between px-1 mb-3">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthYear(m, -1))}
            aria-label="Предыдущий месяц"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#71717A] hover:bg-[#EAE8E1] hover:text-[#18181B] active:scale-95 transition-all cursor-pointer"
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
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#71717A] hover:bg-[#EAE8E1] hover:text-[#18181B] active:scale-95 transition-all cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Умная плашка переноса обязательств в конце месяца */}
        {showRolloverBanner && (
          <div className="bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl p-3.5 mb-3 shadow-xs flex items-start justify-between gap-3">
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

        {/* Главная графитовая карточка капитала + отдельная сводка */}
        <div className="space-y-2.5 mb-5">
          <section className="relative overflow-hidden bg-gradient-to-br from-[#232327] via-[#18181B] to-[#131316] text-[#FAF9F6] rounded-3xl px-5 py-5 shadow-lg shadow-black/10 border border-white/[0.06]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#A1A1AA]">
                Свободно
              </span>

              {metrics.unpaidObligations > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('obligations')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#C2410C]/20 border border-[#FB923C]/20 text-[11px] font-medium text-[#FDBA74] hover:bg-[#C2410C]/30 transition-colors cursor-pointer"
                >
                  <span>К оплате</span>
                  <AmountText
                    amount={metrics.unpaidObligations}
                    sign="none"
                    className="font-semibold"
                    currencyClassName="opacity-70"
                  />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={togglePrivacy}
              aria-pressed={isPrivate}
              title={isPrivate ? 'Нажмите, чтобы показать суммы' : 'Нажмите, чтобы скрыть суммы'}
              aria-label={isPrivate ? 'Показать суммы' : 'Скрыть суммы'}
              className={`block text-left text-[36px] leading-none font-semibold mt-2.5 rounded-xl -mx-1 px-1 py-0.5 active:opacity-80 transition-opacity cursor-pointer ${
                metrics.safeToSpend < 0 ? 'text-[#FCA5A5]' : 'text-[#FAF9F6]'
              }`}
            >
              <AmountText
                amount={metrics.safeToSpend}
                sign="auto"
                currencyClassName="opacity-45"
              />
            </button>
          </section>

          {/* Отдельная светлая карточка: Остаток / Доходы / Расходы */}
          <section className="grid grid-cols-3 divide-x divide-[#F2EFE8] bg-[#FFFFFF] border border-[#EAE7DF] rounded-2xl py-3.5 shadow-xs">
            <div className="px-2.5 sm:px-3 min-w-0">
              <span className="block text-[12px] text-[#71717A] mb-1">
                Остаток
              </span>
              <AmountText
                amount={metrics.balance}
                sign="auto"
                className="text-[15px] sm:text-[16px] font-semibold text-[#18181B] block truncate"
              />
            </div>

            <div className="px-2.5 sm:px-3 min-w-0">
              <span className="block text-[12px] text-[#71717A] mb-1">
                Доходы
              </span>
              <AmountText
                amount={metrics.income}
                sign={metrics.income > 0 ? 'plus' : 'none'}
                className="text-[15px] sm:text-[16px] font-semibold text-[#2E6F40] block truncate"
              />
            </div>

            <div className="px-2.5 sm:px-3 min-w-0">
              <span className="block text-[12px] text-[#71717A] mb-1">
                Расходы
              </span>
              <AmountText
                amount={metrics.expense}
                sign={metrics.expense > 0 ? 'minus' : 'none'}
                className="text-[15px] sm:text-[16px] font-semibold text-[#C2410C] block truncate"
              />
            </div>
          </section>
        </div>

        {/* Переключатель вкладок */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EAE8E1] rounded-2xl mb-4">
          <button
            type="button"
            onClick={() => setActiveTab('history')}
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
            onClick={() => setActiveTab('obligations')}
            className={`py-2 px-3 rounded-xl text-sm font-medium transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'obligations'
                ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            <span>Обязательства</span>
            {unpaidCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[11px] tabular-nums font-semibold bg-[#C2410C]/15 text-[#C2410C]">
                {unpaidCount}
              </span>
            )}
          </button>
        </div>

        {/* Контент активной вкладки */}
        <main className="flex-1">
          {loading ? (
            activeTab === 'history' ? (
              <HistorySkeleton />
            ) : (
              <ObligationsSkeleton />
            )
          ) : activeTab === 'history' ? (
            <HistoryList
              transactions={transactions}
              onEditTransaction={openEditTransaction}
            />
          ) : (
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
      />

      {/* Шторки ввода, редактирования, переноса и выбора месяца */}
      <TransactionSheet
        isOpen={txSheetOpen}
        onClose={() => setTxSheetOpen(false)}
        onSaved={fetchMonthData}
        onAiTextSubmit={(text) => parseAndSaveWithAI({ text })}
        selectedMonth={selectedMonth}
        transactionToEdit={editingTx}
      />

      <ObligationSheet
        isOpen={obSheetOpen}
        onClose={() => setObSheetOpen(false)}
        onSaved={fetchMonthData}
        selectedMonth={selectedMonth}
        obligationToEdit={editingOb}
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
    </div>
  );
}