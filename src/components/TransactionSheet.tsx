'use client';

import { useState, FormEvent, KeyboardEvent } from 'react';
import {
  Hash,
  Loader2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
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
import { normalizeTags, parseTagsInput } from '@/lib/tags';
import { triggerHaptic } from '@/lib/haptics';
import { BottomSheet } from '@/components/BottomSheet';

interface TransactionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onAiTextSubmit: (text: string) => Promise<boolean>;
  selectedMonth: string;
  transactionToEdit: Transaction | null;
  existingTags?: string[];
}

type SheetMode = 'ai' | 'manual';

export function TransactionSheet(props: TransactionSheetProps) {
  const isEditing = Boolean(props.transactionToEdit);

  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title={isEditing ? 'Редактировать операцию' : 'Добавить операцию'}
      contentClassName="px-5 pb-7 overflow-y-auto"
    >
      <TransactionSheetContent
        key={`${props.transactionToEdit?.id ?? 'new'}-${props.selectedMonth}`}
        {...props}
      />
    </BottomSheet>
  );
}

function TransactionSheetContent({
  isOpen,
  onClose,
  onSaved,
  onAiTextSubmit,
  selectedMonth,
  transactionToEdit,
  existingTags = [],
}: TransactionSheetProps) {
  const [mode, setMode] = useState<SheetMode>(() =>
    transactionToEdit ? 'manual' : 'ai'
  );
  const [aiText, setAiText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const [type, setType] = useState<TransactionType>(
    () => transactionToEdit?.type ?? 'expense'
  );
  const [amount, setAmount] = useState(() =>
    transactionToEdit ? String(transactionToEdit.amount) : ''
  );
  const [title, setTitle] = useState(() => transactionToEdit?.title ?? '');
  const [category, setCategory] = useState<Category>(
    () => transactionToEdit?.category ?? 'Продукты'
  );
  const [dateStr, setDateStr] = useState(() =>
    transactionToEdit
      ? toDateInputValue(transactionToEdit.created_at)
      : getDefaultDateForMonth(selectedMonth)
  );
  const [tags, setTags] = useState<string[]>(() =>
    normalizeTags(transactionToEdit?.tags ?? [])
  );
  const [tagDraft, setTagDraft] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEditing = Boolean(transactionToEdit);

  const suggestedTags = existingTags
    .filter((tag) => !tags.includes(tag))
    .slice(0, 6);

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType === 'income') {
      setCategory('Доходы');
    } else if (category === 'Доходы') {
      setCategory('Продукты');
    }
  };

  const commitDraftTags = () => {
    const parsed = parseTagsInput(tagDraft);
    if (parsed.length === 0) return;
    setTags((prev) => normalizeTags([...prev, ...parsed]));
    setTagDraft('');
  };

  const handleTagInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
      if (tagDraft.trim()) {
        e.preventDefault();
        commitDraftTags();
      } else if (e.key === 'Enter') {
        e.preventDefault();
      }
    } else if (e.key === 'Backspace' && !tagDraft && tags.length > 0) {
      setTags((prev) => prev.slice(0, -1));
    }
  };

  const removeTag = (tagToRemove: string) => {
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleAiSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = aiText.trim();
    if (!cleaned) {
      triggerHaptic('error');
      setError('Напишите хотя бы одну операцию и сумму');
      return;
    }

    setError(null);
    setAiLoading(true);
    try {
      await onAiTextSubmit(cleaned);
    } finally {
      setAiLoading(false);
      // Плавно сворачиваем шторку и при успехе, и при ошибке (чтобы сразу было видно Toast)
      onClose();
    }
  };

  const handleAiKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!aiLoading && isOpen) {
        void handleAiSubmit();
      }
    }
  };

  const handleManualSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount.replace(',', '.').trim());
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      triggerHaptic('error');
      setError('Введите корректную сумму больше 0');
      return;
    }

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      triggerHaptic('error');
      setError('Укажите короткое название операции');
      return;
    }

    const finalTags = normalizeTags([...tags, ...parseTagsInput(tagDraft)]);

    setSubmitting(true);

    try {
      const payload = {
        type,
        amount: Math.round(parsedAmount * 100) / 100,
        category,
        title: cleanTitle,
        tags: finalTags,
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
      triggerHaptic('error');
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

      triggerHaptic('light');
      await onSaved();
      onClose();
    } catch (err) {
      console.error(err);
      triggerHaptic('error');
      setError('Не удалось удалить операцию.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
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
                ? 'bg-[#FFFFFF] text-[#18181B] border border-[#E6E4DD]'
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
                ? 'bg-[#FFFFFF] text-[#18181B] border border-[#E6E4DD]'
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
              Напишите своими словами (можно сразу несколько и с #тегами)
            </label>
            <textarea
              rows={3}
              autoFocus
              value={aiText}
              onChange={(e) => setAiText(e.target.value)}
              onKeyDown={handleAiKeyDown}
              disabled={aiLoading || !isOpen}
              placeholder={
                'Например: Кофе 350 и такси 420 #поездка\nИли: Вчера продукты в Пятёрочке 2150\nИли: Пришёл аванс 30000'
              }
              className="w-full px-3.5 py-3 bg-[#F7F6F2] border border-[#E6E4DD] rounded-2xl text-sm text-[#18181B] placeholder:text-[#71717A]/60 focus:outline-none focus:border-[#18181B] resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={aiLoading || !isOpen || !aiText.trim()}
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
                  ? 'bg-[#FFFFFF] text-[#C2410C] border border-[#E6E4DD]'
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
                  ? 'bg-[#FFFFFF] text-[#2E6F40] border border-[#E6E4DD]'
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
              className="w-full px-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl tabular-nums text-xl font-semibold text-[#18181B] placeholder:text-[#71717A]/50 focus:outline-none focus:border-[#18181B]"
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

          {/* Опциональные #теги */}
          <div>
            <label className="block text-xs font-medium text-[#71717A] mb-1">
              Теги (необязательно)
            </label>

            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-lg bg-[#18181B] text-[#FAF9F6] text-xs font-medium"
                  >
                    <span>#{tag}</span>
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      aria-label={`Удалить тег ${tag}`}
                      className="p-0.5 rounded hover:bg-white/15 transition-colors cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Hash className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={handleTagInputKeyDown}
                  placeholder="поездка, подарки, ремонт..."
                  className="w-full pl-8 pr-3 py-2 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl text-xs text-[#18181B] placeholder:text-[#71717A]/60 focus:outline-none focus:border-[#18181B]"
                />
              </div>

              <button
                type="button"
                disabled={!tagDraft.trim()}
                onClick={commitDraftTags}
                aria-label="Добавить тег"
                className="h-[34px] px-2.5 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-[#18181B] hover:border-[#18181B] disabled:opacity-40 transition-colors cursor-pointer flex items-center justify-center"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {suggestedTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {suggestedTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setTags((prev) => normalizeTags([...prev, tag]))
                    }
                    className="px-2 py-0.5 rounded-lg bg-[#F4F2EC] border border-[#E8E5DC] text-[11px] font-medium text-[#71717A] hover:text-[#18181B] hover:border-[#C8C5BC] transition-colors cursor-pointer"
                  >
                    +#{tag}
                  </button>
                ))}
              </div>
            )}
          </div>

          {transactionToEdit?.raw_input && (
            <div className="p-3 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-xs text-[#71717A]">
              <span className="font-medium text-[#18181B]">Исходная фраза:</span>{' '}
              «{transactionToEdit.raw_input}»
            </div>
          )}

          {transactionToEdit?.obligation_id && (
            <div className="p-3 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-xs text-[#71717A]">
              Эта операция создана оплатой обязательства. Если удалить её,
              обязательство автоматически снова станет неоплаченным.
            </div>
          )}

          {/* Кнопки действий */}
          <div className="pt-2 flex items-center gap-2.5">
            {isEditing && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting || submitting || !isOpen}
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
              disabled={submitting || deleting || !isOpen}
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
  );
}