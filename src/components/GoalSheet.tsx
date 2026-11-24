'use client';

import { useState, FormEvent } from 'react';
import { Archive, ArchiveRestore, Loader2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Goal } from '@/types/database';
import { triggerHaptic } from '@/lib/haptics';
import { BottomSheet } from '@/components/BottomSheet';

interface GoalSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (message?: string) => Promise<void>;
  goalToEdit: Goal | null;
}

export function GoalSheet(props: GoalSheetProps) {
  const isEditing = Boolean(props.goalToEdit);

  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title={isEditing ? 'Редактировать цель' : 'Новая цель'}
      contentClassName="px-5 pb-7 overflow-y-auto"
    >
      <GoalSheetContent
        key={props.goalToEdit?.id ?? 'new-goal'}
        {...props}
      />
    </BottomSheet>
  );
}

function GoalSheetContent({ onClose, onSaved, goalToEdit }: GoalSheetProps) {
  const isEditing = Boolean(goalToEdit);

  const [title, setTitle] = useState(() => goalToEdit?.title ?? '');
  const [targetAmount, setTargetAmount] = useState(() =>
    goalToEdit ? String(goalToEdit.target_amount) : ''
  );
  const [initialSaved, setInitialSaved] = useState(() =>
    goalToEdit ? String(goalToEdit.saved_amount) : ''
  );
  const [deadline, setDeadline] = useState(() => goalToEdit?.deadline ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      triggerHaptic('error');
      setError('Укажите название цели');
      return;
    }

    const parsedTarget = Number(targetAmount.replace(',', '.').trim());
    if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
      triggerHaptic('error');
      setError('Укажите целевую сумму больше 0');
      return;
    }

    const trimmedSaved = initialSaved.replace(',', '.').trim();
    const parsedSaved = trimmedSaved ? Number(trimmedSaved) : 0;
    if (!Number.isFinite(parsedSaved) || parsedSaved < 0) {
      triggerHaptic('error');
      setError('Отложенная сумма не может быть отрицательной');
      return;
    }

    setSubmitting(true);

    try {
      const cleanTarget = Math.round(parsedTarget * 100) / 100;
      const cleanSaved = Math.round(parsedSaved * 100) / 100;
      const cleanDeadline = deadline.trim() || null;

      if (goalToEdit) {
        const { error: updateError } = await supabase
          .from('goals')
          .update({
            title: cleanTitle,
            target_amount: cleanTarget,
            deadline: cleanDeadline,
          })
          .eq('id', goalToEdit.id);

        if (updateError) throw updateError;
        await onSaved(`Обновлено: ${cleanTitle}`);
      } else {
        const { error: insertError } = await supabase.from('goals').insert({
          title: cleanTitle,
          target_amount: cleanTarget,
          saved_amount: cleanSaved,
          deadline: cleanDeadline,
          is_archived: false,
        });

        if (insertError) throw insertError;
        await onSaved(`Цель создана: ${cleanTitle}`);
      }

      onClose();
    } catch (err) {
      console.error('Ошибка сохранения цели:', err);
      triggerHaptic('error');
      setError('Не удалось сохранить цель. Попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!goalToEdit) return;
    setArchiving(true);
    setError(null);

    try {
      const nextArchived = !goalToEdit.is_archived;
      const { error: updateError } = await supabase
        .from('goals')
        .update({ is_archived: nextArchived })
        .eq('id', goalToEdit.id);

      if (updateError) throw updateError;

      await onSaved(
        nextArchived
          ? `Цель «${goalToEdit.title}» убрана в архив`
          : `Цель «${goalToEdit.title}» возвращена из архива`
      );
      onClose();
    } catch (err) {
      console.error('Ошибка архивации цели:', err);
      triggerHaptic('error');
      setError('Не удалось обновить статус цели.');
    } finally {
      setArchiving(false);
    }
  };

  const handleDelete = async () => {
    if (!goalToEdit) return;
    setDeleting(true);
    setError(null);

    try {
      const { error: deleteError } = await supabase
        .from('goals')
        .delete()
        .eq('id', goalToEdit.id);

      if (deleteError) throw deleteError;

      triggerHaptic('light');
      await onSaved(`Цель «${goalToEdit.title}» удалена`);
      onClose();
    } catch (err) {
      console.error('Ошибка удаления цели:', err);
      triggerHaptic('error');
      setError('Не удалось удалить цель.');
    } finally {
      setDeleting(false);
    }
  };

  const busy = submitting || archiving || deleting;

  return (
    <div>
      {error && (
        <div className="mb-4 p-3 rounded-xl bg-[#C2410C]/10 border border-[#C2410C]/20 text-xs text-[#C2410C]">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-[#71717A] mb-1">
            Название цели
          </label>
          <input
            type="text"
            required
            autoFocus={!isEditing}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: Подушка, Отпуск, Ноутбук"
            className="w-full px-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl text-sm text-[#18181B] placeholder:text-[#71717A]/60 focus:outline-none focus:border-[#18181B]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#71717A] mb-1">
            Целевая сумма (₽)
          </label>
          <input
            type="text"
            inputMode="decimal"
            required
            value={targetAmount}
            onChange={(e) => setTargetAmount(e.target.value)}
            placeholder="50000"
            className="w-full px-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl tabular-nums text-xl font-semibold text-[#18181B] placeholder:text-[#71717A]/50 focus:outline-none focus:border-[#18181B]"
          />
        </div>

        {!isEditing && (
          <div>
            <label className="block text-xs font-medium text-[#71717A] mb-1">
              Отложить сразу (₽, необязательно)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={initialSaved}
              onChange={(e) => setInitialSaved(e.target.value)}
              placeholder="0"
              className="w-full px-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl tabular-nums text-base font-medium text-[#18181B] placeholder:text-[#71717A]/50 focus:outline-none focus:border-[#18181B]"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[#71717A] mb-1">
            Срок (необязательно)
          </label>
          <input
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl text-sm text-[#18181B] focus:outline-none focus:border-[#18181B]"
          />
        </div>

        {isEditing && goalToEdit && (
          <div className="pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleArchive}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-xs font-medium text-[#18181B] hover:border-[#18181B] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {archiving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : goalToEdit.is_archived ? (
                <>
                  <ArchiveRestore className="w-4 h-4 text-[#2E6F40]" />
                  <span>Вернуть из архива</span>
                </>
              ) : (
                <>
                  <Archive className="w-4 h-4 text-[#71717A]" />
                  <span>Убрать в архив (освободит резерв)</span>
                </>
              )}
            </button>
          </div>
        )}

        <div className="pt-2 flex items-center gap-2.5">
          {isEditing && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={busy}
              title="Удалить цель"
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
            disabled={busy}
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
              'Создать цель'
            )}
          </button>
        </div>
      </form>
    </div>
  );
}