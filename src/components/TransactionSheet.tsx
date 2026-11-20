'use client';

import { useState, useEffect, FormEvent, KeyboardEvent } from 'react';
import { X, Trash2, Loader2, Sparkles, SlidersHorizontal } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  CATEGORIES,
  type Category,
  type Transaction,
  type TransactionType,
} from '@/types/database';
import {
  dateInputToISO,
  getDefaultDateForMonth,
  toDateInputValue,
} from '@/lib/format';

interface TransactionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onAiTextSubmit: (text: string) => Promise<boolean>;
  selectedMonth: string;
  transactionToEdit: Transaction | null;
}

type SheetMode = 'ai' | 'manual';

export function TransactionSheet({
  isOpen,
  onClose,
  onSaved,
  onAiTextSubmit,
  selectedMonth,
  transactionToEdit,
}: TransactionSheetProps) {
  const [mode, setMode] = useState<SheetMode>('ai');
  const [aiText, setAiText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>('Продукты');
  const [dateStr, setDateStr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setAiLoading(false);

    if (transactionToEdit) {
      setMode('manual');
      setType(transactionToEdit.type);
      setAmount(String(transactionToEdit.amount));
      setTitle(transactionToEdit.title);
      setCategory(transactionToEdit.category);
      setDateStr(toDateInputValue(transactionToEdit.created_at));
    } else {
      setMode('ai');
      setAiText('');
      setType('expense');
      setAmount('');
      setTitle('');
      setCategory('Продукты');
      setDateStr(getDefaultDateForMonth(selectedMonth));
    }
  }, [isOpen, transactionToEdit, selectedMonth]);

  if (!isOpen) return null;

  const isEditing = Boolean(transactionToEdit);

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType === 'income') {
      setCategory('Доходы');
    } else if (category === 'Доходы') {
      setCategory('Продукты');
    }
  };

  const handleAiSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = aiText.trim();
    if (!cleaned) {
      setError('Напишите хотя бы одну операцию и сумму');
      return;
    }

    setError(null);
    setAiLoading(true);
    const ok = await onAiTextSubmit(cleaned);
    setAiLoading(false);

    if (ok) {
      onClose();
    }
  };

  const handleAiKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!aiLoading) {
        void handleAiSubmit();
      }
    }
  };

  const handleManualSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount.replace(',', '.').trim());
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Введите корректную сумму больше 0');
      return;
    }

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Укажите короткое название операции');
      return;
    }

    setSubmitting(true);

    try {
      const payload = {
        type,
        amount: Math.round(parsedAmount * 100) / 100,
        category,
        title: cleanTitle,
        created_at: dateInputToISO(dateStr),
      };

      if (transactionToEdit) {
        const { error: updateError } = await supabase
          .from('transactions')
          .update(payload)
          .eq('id', transactionToEdit.id);

        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase
          .from('transactions')
          .insert({
            ...payload,
            input_method: 'text',
            raw_input: null,
            obligation_id: null,
          });

        if (insertError) throw insertError;
      }

      await onSaved();
      onClose();
    } catch (err) {
      console.error(err);
      setError('Не удалось сохранить операцию. Попробуйте еще раз.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!transactionToEdit) return;
    setDeleting(true);
    setError(null);

    try {
      const { error: deleteError } = await supabase
        .from('transactions')
        .delete()
        .eq('id', transactionToEdit.id);

      if (deleteError) throw deleteError;

      await onSaved();
      onClose();
    } catch (err) {
      console.error(err);
      setError('Не удалось удалить операцию.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#FFFFFF] border-t border-x border-[#E6E4DD] rounded-t-3xl p-5 pb-7 max-h-[90vh] overflow-y-auto shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Заголовок шторки */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-[#18181B]">
            {isEditing ? 'Редактировать операцию' : 'Добавить операцию'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#71717A] hover:bg-[#F7F6F2] hover:text-[#18181B] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Переключатель режима: ИИ-строка / Вручную (только при создании) */}
        {!isEditing && (
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F7F6F2] rounded-xl border border-[#E6E4DD] mb-4">
            <button
              type="button"
              onClick={() => {
                setMode('ai');
                setError(null);
              }}
              className={`py-2 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'ai'
                  ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs border border-[#E6E4DD]'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#2E6F40]" />
              ИИ-строка
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('manual');
                setError(null);
              }}
              className={`py-2 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'manual'
                  ? 'bg-[#FFFFFF] text-[#18181B] shadow-xs border border-[#E6E4DD]'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Вручную
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-[#C2410C]/10 border border-[#C2410C]/20 text-xs text-[#C2410C]">
            {error}
          </div>
        )}

        {/* РЕЖИМ 1: Умная ИИ-строка */}
        {!isEditing && mode === 'ai' ? (
          <form onSubmit={handleAiSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#71717A] mb-1.5">
                Напишите своими словами (можно сразу несколько)
              </label>
              <textarea
                rows={3}
                autoFocus
                value={aiText}
                onChange={(e) => setAiText(e.target.value)}
                onKeyDown={handleAiKeyDown}
                disabled={aiLoading}
                placeholder="Например: Кофе 350 и такси 420&#10;Или: Вчера продукты в Пятёрочке 2150&#10;Или: Пришёл аванс 30000"
                className="w-full px-3.5 py-3 bg-[#F7F6F2] border border-[#E6E4DD] rounded-2xl text-sm text-[#18181B] placeholder:text-[#71717A]/60 focus:outline-none focus:border-[#18181B] resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={aiLoading || !aiText.trim()}
              className="w-full py-3 px-4 rounded-xl bg-[#18181B] text-[#FFFFFF] text-sm font-medium hover:bg-[#18181B]/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {aiLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Распознаём...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Распознать и сохранить
                </>
              )}
            </button>
          </form>
        ) : (
          /* РЕЖИМ 2: Ручная форма (создание или редактирование) */
          <form onSubmit={handleManualSubmit} className="space-y-3.5">
            {/* Переключатель Расход / Доход */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F7F6F2] rounded-xl border border-[#E6E4DD]">
              <button
                type="button"
                onClick={() => handleTypeChange('expense')}
                className={`py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  type === 'expense'
                    ? 'bg-[#FFFFFF] text-[#C2410C] shadow-xs border border-[#E6E4DD]'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                Расход
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange('income')}
                className={`py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  type === 'income'
                    ? 'bg-[#FFFFFF] text-[#2E6F40] shadow-xs border border-[#E6E4DD]'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                Доход
              </button>
            </div>

            {/* Сумма */}
            <div>
              <label className="block text-xs font-medium text-[#71717A] mb-1">
                Сумма (₽)
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                autoFocus={!isEditing}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl font-mono text-xl font-semibold text-[#18181B] placeholder:text-[#71717A]/50 focus:outline-none focus:border-[#18181B]"
              />
            </div>

            {/* Название */}
            <div>
              <label className="block text-xs font-medium text-[#71717A] mb-1">
                Название
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  type === 'income'
                    ? 'Например: Аванс'
                    : 'Например: Кофе и круассан'
                }
                className="w-full px-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl text-sm text-[#18181B] placeholder:text-[#71717A]/60 focus:outline-none focus:border-[#18181B]"
              />
            </div>

            {/* Категория и Дата */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#71717A] mb-1">
                  Категория
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as Category)}
                  className="w-full px-3 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl text-sm text-[#18181B] focus:outline-none focus:border-[#18181B]"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#71717A] mb-1">
                  Дата
                </label>
                <input
                  type="date"
                  required
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl text-sm text-[#18181B] focus:outline-none focus:border-[#18181B]"
                />
              </div>
            </div>

            {transactionToEdit?.raw_input && (
              <div className="p-3 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-xs text-[#71717A]">
                <span className="font-medium text-[#18181B]">Исходная фраза:</span>{' '}
                «{transactionToEdit.raw_input}»
              </div>
            )}

            {transactionToEdit?.obligation_id && (
              <div className="p-3 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-xs text-[#71717A]">
                Эта операция создана оплатой обязательства. Если удалить её, обязательство автоматически снова станет неоплаченным.
              </div>
            )}

            {/* Кнопки действий */}
            <div className="pt-2 flex items-center gap-2.5">
              {isEditing && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting || submitting}
                  title="Удалить операцию"
                  className="p-3 rounded-xl border border-[#C2410C]/30 bg-[#C2410C]/10 text-[#C2410C] hover:bg-[#C2410C]/15 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {deleting ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Trash2 className="w-5 h-5" />
                  )}
                </button>
              )}

              <button
                type="submit"
                disabled={submitting || deleting}
                className="flex-1 py-3 px-4 rounded-xl bg-[#18181B] text-[#FFFFFF] text-sm font-medium hover:bg-[#18181B]/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Сохраняем...
                  </>
                ) : isEditing ? (
                  'Сохранить изменения'
                ) : (
                  'Добавить операцию'
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}