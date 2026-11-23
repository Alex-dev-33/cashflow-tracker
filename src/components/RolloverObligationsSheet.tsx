'use client';

import { useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Obligation } from '@/types/database';
import { formatMonthYearRu, formatTargetMonthLabel } from '@/lib/format';
import { getCategoryMeta } from '@/lib/categories';
import { triggerHaptic } from '@/lib/haptics';
import { AmountText } from '@/components/AmountText';
import { BottomSheet } from '@/components/BottomSheet';

export interface RolloverResult {
  insertedTitles: string[];
  skippedCount: number;
  targetLabel: string;
}

interface RolloverObligationsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  sourceMonth: string;
  targetMonth: string;
  obligations: Obligation[];
  onRolledOver: (result: RolloverResult) => Promise<void>;
}

function makeDedupeKey(title: string, dueDay: number): string {
  return `${title.trim().toLowerCase()}::${dueDay}`;
}

export function RolloverObligationsSheet(props: RolloverObligationsSheetProps) {
  const targetLabel = useMemo(
    () => formatTargetMonthLabel(props.sourceMonth, props.targetMonth),
    [props.sourceMonth, props.targetMonth]
  );

  return (
    <BottomSheet
      isOpen={props.isOpen}
      onClose={props.onClose}
      title={`Перенести на ${targetLabel}`}
    >
      <RolloverObligationsSheetContent
        key={`${props.sourceMonth}-${props.obligations.length}`}
        {...props}
        targetLabel={targetLabel}
      />
    </BottomSheet>
  );
}

function RolloverObligationsSheetContent({
  onClose,
  sourceMonth,
  targetMonth,
  targetLabel,
  obligations,
  onRolledOver,
}: RolloverObligationsSheetProps & { targetLabel: string }) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(obligations.map((ob) => ob.id))
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedObligations = useMemo(
    () => obligations.filter((ob) => selectedIds.has(ob.id)),
    [obligations, selectedIds]
  );

  const selectedTotal = useMemo(
    () =>
      Math.round(
        selectedObligations.reduce(
          (acc, ob) => acc + (Number(ob.amount) || 0),
          0
        ) * 100
      ) / 100,
    [selectedObligations]
  );

  const allSelected =
    obligations.length > 0 && selectedIds.size === obligations.length;

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(obligations.map((ob) => ob.id)));
    }
  };

  const handleConfirm = async () => {
    if (selectedObligations.length === 0 || submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const { data: existingRows, error: fetchError } = await supabase
        .from('obligations')
        .select('title, due_day')
        .eq('month_year', targetMonth);

      if (fetchError) throw fetchError;

      const existingKeys = new Set(
        (existingRows ?? []).map((row) =>
          makeDedupeKey(String(row.title), Number(row.due_day))
        )
      );

      const rowsToInsert: Array<{
        title: string;
        amount: number;
        category: Obligation['category'];
        due_day: number;
        month_year: string;
        is_paid: boolean;
        paid_at: null;
      }> = [];

      let skippedCount = 0;

      for (const ob of selectedObligations) {
        const key = makeDedupeKey(ob.title, ob.due_day);
        if (existingKeys.has(key)) {
          skippedCount += 1;
          continue;
        }
        existingKeys.add(key);
        rowsToInsert.push({
          title: ob.title.trim(),
          amount: Number(ob.amount),
          category: ob.category,
          due_day: ob.due_day,
          month_year: targetMonth,
          is_paid: false,
          paid_at: null,
        });
      }

      if (rowsToInsert.length > 0) {
        const { error: insertError } = await supabase
          .from('obligations')
          .insert(rowsToInsert);

        if (insertError) throw insertError;
      }

      await onRolledOver({
        insertedTitles: rowsToInsert.map((row) => row.title),
        skippedCount,
        targetLabel,
      });
      onClose();
    } catch (err) {
      console.error('Ошибка переноса обязательств:', err);
      triggerHaptic('error');
      setError('Не удалось перенести обязательства. Попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <p className="text-xs text-[#71717A] -mt-1.5 mb-4 shrink-0">
        Из периода «{formatMonthYearRu(sourceMonth)}». Снимите галочку с разовых
        платежей — дубликаты будут пропущены автоматически.
      </p>

      {error && (
        <div className="mb-3 p-3 rounded-xl bg-[#C2410C]/10 border border-[#C2410C]/20 text-xs text-[#C2410C] shrink-0">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between text-xs mb-2 px-1 shrink-0">
        <button
          type="button"
          onClick={toggleAll}
          className="font-medium text-[#18181B] hover:text-[#71717A] transition-colors cursor-pointer"
        >
          {allSelected ? 'Снять всё' : 'Выбрать всё'}
        </button>
        <span className="text-[#71717A]">
          Выбрано:{' '}
          <span className="tabular-nums font-semibold text-[#18181B]">
            {selectedObligations.length}
          </span>{' '}
          ·{' '}
          <AmountText
            amount={selectedTotal}
            sign="none"
            className="font-semibold text-[#18181B]"
          />
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-[#F7F6F2] border border-[#E6E4DD] rounded-2xl divide-y divide-[#E6E4DD] mb-4">
        {obligations.map((ob) => {
          const checked = selectedIds.has(ob.id);
          const meta = getCategoryMeta(ob.category);
          const CategoryIcon = meta.icon;

          return (
            <button
              key={ob.id}
              type="button"
              onClick={() => toggleItem(ob.id)}
              className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-[#FFFFFF]/70 transition-colors cursor-pointer"
            >
              <span
                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  checked
                    ? 'bg-[#18181B] border-[#18181B] text-[#FFFFFF]'
                    : 'bg-[#FFFFFF] border-[#C8C5BC]'
                }`}
              >
                {checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
              </span>

              <span
                className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center transition-opacity ${
                  meta.bgClass
                } ${meta.textClass} ${checked ? '' : 'opacity-45'}`}
              >
                <CategoryIcon className="w-4 h-4" />
              </span>

              <div className="min-w-0 flex-1">
                <div
                  className={`text-sm font-medium truncate ${
                    checked ? 'text-[#18181B]' : 'text-[#71717A]'
                  }`}
                >
                  {ob.title}
                </div>
                <div className="text-xs text-[#71717A] mt-0.5 flex items-center gap-1.5">
                  <span>до {ob.due_day}-го</span>
                  <span className="text-[#C8C5BC]">·</span>
                  <span className="truncate">{ob.category}</span>
                </div>
              </div>

              <AmountText
                amount={Number(ob.amount)}
                sign="none"
                className={`text-sm font-semibold whitespace-nowrap ${
                  checked ? 'text-[#18181B]' : 'text-[#71717A]'
                }`}
              />
            </button>
          );
        })}
      </div>

      <button
        type="button"
        disabled={selectedObligations.length === 0 || submitting}
        onClick={handleConfirm}
        className="w-full py-3 px-4 rounded-xl bg-[#18181B] text-[#FFFFFF] text-sm font-medium hover:bg-[#18181B]/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 shrink-0 cursor-pointer"
      >
        {submitting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Переносим...
          </>
        ) : (
          <>
            <span>Перенести ({selectedObligations.length})</span>
            {selectedObligations.length > 0 && (
              <span className="text-xs opacity-80">
                ·{' '}
                <AmountText
                  amount={selectedTotal}
                  sign="none"
                  currencyClassName="opacity-75"
                />
              </span>
            )}
          </>
        )}
      </button>
    </>
  );
}