'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LogOut } from 'lucide-react';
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
  getCurrentMonthYear,
  getISOFromDateOffset,
  getMonthBoundsISO,
  getMonthYearFromISO,
  getPaymentTimestampForMonth,
  shiftMonthYear,
  toDateInputValue,
} from '@/lib/format';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { DashboardLists, type ActiveTab } from '@/components/DashboardLists';
import { BottomDock, type ToastState } from '@/components/BottomDock';
import { TransactionSheet } from '@/components/TransactionSheet';
import { ObligationSheet } from '@/components/ObligationSheet';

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

export function DashboardShell({ userEmail }: DashboardShellProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getCurrentMonthYear()
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('history');

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [obligations, setObligations] = useState<Obligation[]>([]);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isParsingVoice, setIsParsingVoice] = useState(false);

  const pendingSaveRef = useRef<Promise<Transaction[]> | null>(null);

  // Состояние шторок (Bottom Sheets)
  const [txSheetOpen, setTxSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [obSheetOpen, setObSheetOpen] = useState(false);
  const [editingOb, setEditingOb] = useState<Obligation | null>(null);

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

  const fetchMonthData = useCallback(async () => {
    setLoading(true);
    const { startISO, endISO } = getMonthBoundsISO(selectedMonth);

    const [txResult, obResult] = await Promise.all([
      supabase
        .from('transactions')
        .select('*')
        .gte('created_at', startISO)
        .lt('created_at', endISO)
        .order('created_at', { ascending: false }),
      supabase
        .from('obligations')
        .select('*')
        .eq('month_year', selectedMonth)
        .order('is_paid', { ascending: true })
        .order('due_day', { ascending: true }),
    ]);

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

    setLoading(false);
  }, [selectedMonth, showToast]);

  useEffect(() => {
    fetchMonthData();
  }, [fetchMonthData]);

  const metrics = useMemo(
    () => calculateMonthMetrics(transactions, obligations),
    [transactions, obligations]
  );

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

        formData.append('currentDate', toDateInputValue(new Date()));

        const response = await fetch('/api/parse', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          body: formData,
        });

        const data = (await response.json()) as ParseApiResponse;

        if (!response.ok || data.error || !data.transactions?.length) {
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
          created_at: getISOFromDateOffset(item.date_offset_days),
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
          showToast('Не удалось сохранить операцию в базу', { isError: true });
        });

        return true;
      } catch (err) {
        console.error('Ошибка запроса /api/parse:', err);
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

      showToast(`Оплачено: ${ob.title}`);
      await fetchMonthData();
    } catch (err) {
      console.error(err);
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
      <div className="max-w-md mx-auto min-h-screen flex flex-col px-4 pt-4 pb-28">
        {/* Верхняя строка */}
        <header className="flex items-center justify-between mb-4">
          <span className="text-base font-semibold tracking-tight text-[#18181B]">
            Cashflow
          </span>

          <button
            type="button"
            onClick={handleSignOut}
            title={`Выйти (${userEmail})`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#FFFFFF] border border-[#E6E4DD] text-xs font-medium text-[#71717A] hover:text-[#18181B] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Выйти
          </button>
        </header>

        {/* Переключатель месяцев */}
        <div className="flex items-center justify-between bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl px-2 py-1.5 mb-3 shadow-xs">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthYear(m, -1))}
            aria-label="Предыдущий месяц"
            className="p-2 rounded-xl text-[#71717A] hover:bg-[#F7F6F2] hover:text-[#18181B] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <span className="text-sm font-semibold text-[#18181B] select-none">
            {formatMonthYearRu(selectedMonth)}
          </span>

          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthYear(m, 1))}
            aria-label="Следующий месяц"
            className="p-2 rounded-xl text-[#71717A] hover:bg-[#F7F6F2] hover:text-[#18181B] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Карточка 4 метрик */}
        <section className="bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl p-5 shadow-xs mb-4">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
              Свободно
            </span>
            {metrics.unpaidObligations > 0 && (
              <span className="text-xs text-[#C2410C] font-medium">
                К оплате:{' '}
                <span className="font-mono">
                  {formatRub(metrics.unpaidObligations)}
                </span>
              </span>
            )}
          </div>

          <div
            className={`font-mono text-3xl font-semibold tracking-tight mt-1 ${
              metrics.safeToSpend < 0 ? 'text-[#C2410C]' : 'text-[#2E6F40]'
            }`}
          >
            {formatRub(metrics.safeToSpend)}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-4 mt-4 border-t border-[#E6E4DD]">
            <div>
              <span className="block text-[11px] text-[#71717A] mb-0.5">
                Остаток
              </span>
              <span className="font-mono text-sm font-medium text-[#18181B]">
                {formatRub(metrics.balance)}
              </span>
            </div>

            <div>
              <span className="block text-[11px] text-[#71717A] mb-0.5">
                Доходы
              </span>
              <span className="font-mono text-sm font-medium text-[#2E6F40]">
                {formatRub(metrics.income, { showPlus: true })}
              </span>
            </div>

            <div>
              <span className="block text-[11px] text-[#71717A] mb-0.5">
                Расходы
              </span>
              <span className="font-mono text-sm font-medium text-[#C2410C]">
                {metrics.expense > 0 ? `−${formatRub(metrics.expense)}` : '0 ₽'}
              </span>
            </div>
          </div>
        </section>

        {/* Вкладки «История» и «Обязательства» */}
        <DashboardLists
          activeTab={activeTab}
          onTabChange={setActiveTab}
          selectedMonth={selectedMonth}
          loading={loading}
          transactions={transactions}
          obligations={obligations}
          payingId={payingId}
          onEditTransaction={openEditTransaction}
          onAddObligation={openNewObligation}
          onEditObligation={openEditObligation}
          onPayObligation={handlePayObligation}
        />
      </div>

      {/* Нижний док, индикатор записи и Toast */}
      <BottomDock
        isRecording={isRecording}
        recordingSeconds={recordingSeconds}
        isParsingVoice={isParsingVoice}
        toast={toast}
        onToggleRecording={toggleRecording}
        onCancelRecording={cancelRecording}
        onOpenManualInput={openNewTransaction}
        onFixFromToast={handleFixFromToast}
      />

      {/* Шторки ввода и редактирования */}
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
    </div>
  );
}