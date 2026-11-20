'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Mic,
  Square,
  Keyboard,
  Plus,
  Check,
  Loader2,
  CalendarClock,
  ReceiptText,
  X,
} from 'lucide-react';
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
  formatDayHeader,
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
import { TransactionSheet } from '@/components/TransactionSheet';
import { ObligationSheet } from '@/components/ObligationSheet';

interface DashboardShellProps {
  userEmail: string;
}

type ActiveTab = 'history' | 'obligations';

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

interface ToastState {
  id: number;
  message: string;
  editableTx?: Transaction | null;
  isError?: boolean;
}

function getSupportedAudioMimeType(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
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

  // Состояние записи голоса и ИИ-разбора
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isParsingVoice, setIsParsingVoice] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const cancelRecordingRef = useRef(false);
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

  // Автоскрытие плашки ровно через 4 секунды
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Секундомер во время записи голоса
  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isRecording]);

  // Освобождение микрофона при размонтировании
  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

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

  // Детерминированные метрики месяца
  const metrics = useMemo(
    () => calculateMonthMetrics(transactions, obligations),
    [transactions, obligations]
  );

  // Группировка транзакций по дням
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

  // Общий пайплайн ИИ-парсинга (голос или текст) + оптимистичное сохранение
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

        // Создаем временные объекты для мгновенного (оптимистичного) отображения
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

        // Формируем текст плашки «Поправить»
        const firstItem = optimisticItems[0];
        let summaryText = '';
        if (optimisticItems.length === 1) {
          const sign = firstItem.type === 'income' ? '+' : '−';
          summaryText = `${firstItem.title} • ${sign}${formatRub(firstItem.amount)}`;
        } else {
          const total = optimisticItems.reduce((acc, t) => acc + t.amount, 0);
          summaryText = `Добавлено операций: ${optimisticItems.length} (${formatRub(total)})`;
        }

        showToast(summaryText, { editableTx: firstItem });

        // Сохраняем в Supabase в фоне и подменяем временные ID на реальные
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
            // Если операция относится к другому месяцу — переключаемся туда
            setSelectedMonth(firstMonth);
            setActiveTab('history');
          }

          // Обновляем ссылку на реальную запись в активной плашке «Поправить»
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

  // Старт / остановка записи микрофона
  const stopMediaTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  const handleToggleRecording = async () => {
    if (isParsingVoice) return;

    // Если уже пишем — останавливаем и отправляем в ИИ
    if (isRecording && mediaRecorderRef.current) {
      cancelRecordingRef.current = false;
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    // Проверяем поддержку микрофона
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      showToast('Браузер не поддерживает запись с микрофона', { isError: true });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopMediaTracks();
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];

        if (cancelRecordingRef.current) {
          return;
        }

        const audioBlob = new Blob(chunks, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });

        if (audioBlob.size < 1000) {
          showToast('Запись слишком короткая, попробуйте ещё раз', {
            isError: true,
          });
          return;
        }

        setIsParsingVoice(true);
        await parseAndSaveWithAI({ audio: audioBlob });
        setIsParsingVoice(false);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error('Ошибка доступа к микрофону:', err);
      stopMediaTracks();
      showToast('Разрешите доступ к микрофону в браузере', { isError: true });
    }
  };

  const handleCancelRecording = () => {
    if (!isRecording || !mediaRecorderRef.current) return;
    cancelRecordingRef.current = true;
    mediaRecorderRef.current.stop();
    setIsRecording(false);
    showToast('Запись отменена');
  };

  // Нажатие «Поправить» в 4-секундной плашке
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
        // Ошибка уже показана в catch
      }
      return;
    }

    openEditTransaction(target);
  };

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

  const handleSignOut = async () => {
    await supabase.auth.signOut();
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

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#18181B]">
      <div className="max-w-md mx-auto min-h-screen flex flex-col px-4 pt-4 pb-28">
        {/* Верхняя строка */}
        <header className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold tracking-tight text-[#18181B]">
              Cashflow
            </span>
          </div>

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

        {/* Вкладки: История / Обязательства */}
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
              <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[11px] font-mono font-semibold bg-[#C2410C]/15 text-[#C2410C]">
                {unpaidCount}
              </span>
            )}
          </button>
        </div>

        {/* Контент выбранной вкладки */}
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
                            onClick={() => openEditTransaction(tx)}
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
                onClick={openNewObligation}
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
                          onClick={() => openEditObligation(ob)}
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
                              onClick={() => handlePayObligation(ob)}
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
      </div>

      {/* Статус записи / распознавания голоса */}
      {(isRecording || isParsingVoice) && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40">
          <div className="bg-[#FFFFFF] border border-[#E6E4DD] text-[#18181B] text-xs font-medium px-4 py-2 rounded-full shadow-lg flex items-center gap-2">
            {isRecording ? (
              <>
                <span className="w-2 h-2 rounded-full bg-[#DC2626] animate-pulse" />
                <span>Запись</span>
                <span className="font-mono text-[#DC2626]">
                  {formatTimer(recordingSeconds)}
                </span>
              </>
            ) : (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2E6F40]" />
                <span>Распознаём речь...</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Всплывающая плашка (Toast) на 4 секунды с кнопкой «Поправить» */}
      {toast && !isRecording && !isParsingVoice && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-sm">
          <div
            className={`px-4 py-3 rounded-2xl shadow-lg flex items-center justify-between gap-3 text-xs font-medium ${
              toast.isError
                ? 'bg-[#C2410C] text-[#FFFFFF]'
                : 'bg-[#18181B] text-[#FFFFFF]'
            }`}
          >
            <span className="truncate">{toast.message}</span>

            {toast.editableTx && (
              <button
                type="button"
                onClick={handleFixFromToast}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-[#FFFFFF]/15 hover:bg-[#FFFFFF]/25 text-[#FFFFFF] font-semibold transition-colors cursor-pointer"
              >
                Поправить
              </button>
            )}
          </div>
        </div>
      )}

      {/* Нижний док: Микрофон + Клавиатура */}
      <div className="fixed bottom-0 inset-x-0 z-30 pointer-events-none">
        <div className="max-w-md mx-auto px-4 pb-5 pt-3 bg-gradient-to-t from-[#F7F6F2] via-[#F7F6F2]/95 to-transparent flex items-center justify-center gap-3">
          {isRecording && (
            <button
              type="button"
              onClick={handleCancelRecording}
              aria-label="Отменить запись"
              className="pointer-events-auto h-12 px-4 rounded-full bg-[#FFFFFF] border border-[#E6E4DD] text-[#71717A] hover:text-[#18181B] shadow-md transition-all flex items-center gap-1.5 text-xs font-medium cursor-pointer"
            >
              <X className="w-4 h-4" />
              Отмена
            </button>
          )}

          <button
            type="button"
            disabled={isParsingVoice}
            onClick={handleToggleRecording}
            aria-label={isRecording ? 'Остановить запись' : 'Голосовой ввод'}
            className={`pointer-events-auto w-14 h-14 rounded-full text-[#FFFFFF] shadow-lg active:scale-95 transition-all flex items-center justify-center cursor-pointer disabled:opacity-60 ${
              isRecording
                ? 'bg-[#DC2626] animate-pulse ring-4 ring-[#DC2626]/25'
                : 'bg-[#18181B] hover:bg-[#18181B]/90'
            }`}
          >
            {isParsingVoice ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : isRecording ? (
              <Square className="w-5 h-5 fill-current" />
            ) : (
              <Mic className="w-6 h-6" />
            )}
          </button>

          {!isRecording && (
            <button
              type="button"
              disabled={isParsingVoice}
              onClick={openNewTransaction}
              aria-label="Текстовый или ручной ввод операции"
              className="pointer-events-auto h-14 px-5 rounded-full bg-[#FFFFFF] border border-[#E6E4DD] text-[#18181B] shadow-md hover:bg-[#F7F6F2] active:scale-95 transition-all flex items-center gap-2 text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              <Keyboard className="w-5 h-5 text-[#71717A]" />
              <span>Ввести</span>
            </button>
          )}
        </div>
      </div>

      {/* Шторка транзакции (ИИ-строка + Ручной ввод/редактирование) */}
      <TransactionSheet
        isOpen={txSheetOpen}
        onClose={() => setTxSheetOpen(false)}
        onSaved={fetchMonthData}
        onAiTextSubmit={(text) => parseAndSaveWithAI({ text })}
        selectedMonth={selectedMonth}
        transactionToEdit={editingTx}
      />

      {/* Шторка обязательства */}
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