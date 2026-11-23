'use client';

import { useState, FormEvent } from 'react';
import { Trash2, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { CATEGORIES, type Category, type Obligation } from '@/types/database';
import { formatMonthYearRu } from '@/lib/format';
import { triggerHaptic } from '@/lib/haptics';
import { BottomSheet } from '@/components/BottomSheet';

interface ObligationSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  selectedMonth: string;
  obligationToEdit: Obligation | null;
}

const EXPENSE_CATEGORIES = CATEGORIES.filter((c) => c !== 'Доходы');

export function ObligationSheet(props: ObligationSheetProps) {
  const isEditing = Boolean(props.obligationToEdit);

  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title={isEditing ? 'Редактировать обязательство' : 'Новое обязательство'}
      contentClassName="px-5 pb-7 overflow-y-auto"
    >
      <ObligationSheetContent
        key={`${props.obligationToEdit?.id ?? 'new'}-${props.selectedMonth}`}
        {...props}
      />
    </BottomSheet>
  );
}

function ObligationSheetContent({
  onClose,
  onSaved,
  selectedMonth,
  obligationToEdit,
}: ObligationSheetProps) {
  const [title, setTitle] = useState(() => obligationToEdit?.title ?? '');
  const [amount, setAmount] = useState(() =>
    obligationToEdit ? String(obligationToEdit.amount) : ''
  );
  const [category, setCategory] = useState<Category>(
    () => obligationToEdit?.category ?? 'Жилье и связь'
  );
  const [dueDay, setDueDay] = useState(() =>
    obligationToEdit
      ? String(obligationToEdit.due_day)
      : String(new Date().getDate())
  );
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount.replace(',', '.').trim());
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      triggerHaptic('error');
      setError('Введите сумму больше 0');
      return;
    }

    const parsedDay = Number(dueDay);
    if (!Number.isInteger(parsedDay) || parsedDay < 1 || parsedDay > 31) {
      triggerHaptic('error');
      setError('День оплаты должен быть числом от 1 до 31');
      return;
    }

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      triggerHaptic('error');
      setError('Укажите название обязательства');
      return;
    }

    setSubmitting(true);

    try {
      const payload = {
        title: cleanTitle,
        amount: Math.round(parsedAmount * 100) / 100,
        category,
        due_day: parsedDay,
      };

      if (obligationToEdit) {
        const { error: updateError } = await supabase
          .from('obligations')
          .update(payload)
          .eq('id', obligationToEdit.id);

        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase
          .from('obligations')
          .insert({
            ...payload,
            month_year: selectedMonth,
            is_paid: false,
            paid_at: null,
          });

        if (insertError) throw insertError;
      }

      await onSaved();
      onClose();
    } catch (err) {
      console.error(err);
      triggerHaptic('error');
      setError('Не удалось сохранить обязательство.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!obligationToEdit) return;
    setDeleting(true);
    setError(null);

    try {
      const { error: deleteError } = await supabase
        .from('obligations')
        .delete()
        .eq('id', obligationToEdit.id);

      if (deleteError) throw deleteError;

      triggerHaptic('light');
      await onSaved();
      onClose();
    } catch (err) {
      console.error(err);
      triggerHaptic('error');
      setError('Не удалось удалить обязательство.');
    } finally {
      setDeleting(false);
    }
  };

  const isEditing = Boolean(obligationToEdit);

  return (
    <div>
      <p className="text-xs text-[#71717A] -mt-1.5 mb-4">
        Период:{' '}
        {formatMonthYearRu(obligationToEdit?.month_year ?? selectedMonth)}
      </p>

      {error && (
        <div className="mb-4 p-3 rounded-xl bg-[#C2410C]/10 border border-[#C2410C]/20 text-xs text-[#C2410C]">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-[#71717A] mb-1">
            Название платежа
          </label>
          <input
            type="text"
            required
            autoFocus={!isEditing}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: Ростелеком, Кредит, Стрижка"
            className="w-full px-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl text-sm text-[#18181B] placeholder:text-[#71717A]/60 focus:outline-none focus:border-[#18181B]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#71717A] mb-1">
            Сумма (₽)
          </label>
          <input
            type="text"
            inputMode="decimal"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            className="w-full px-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl tabular-nums text-xl font-semibold text-[#18181B] placeholder:text-[#71717A]/50 focus:outline-none focus:border-[#18181B]"
          />
        </div>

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
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#71717A] mb-1">
              Число месяца (1–31)
            </label>
            <input
              type="number"
              min={1}
              max={31}
              required
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl tabular-nums text-sm text-[#18181B] focus:outline-none focus:border-[#18181B]"
            />
          </div>
        </div>

        <div className="pt-2 flex items-center gap-2.5">
          {isEditing && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting || submitting}
              title="Удалить обязательство"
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
              'Добавить обязательство'
            )}
          </button>
        </div>
      </form>
    </div>
  );
}