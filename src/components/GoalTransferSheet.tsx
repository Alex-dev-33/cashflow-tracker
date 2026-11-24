'use client';

import { useState, FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Goal } from '@/types/database';
import { formatRub } from '@/lib/format';
import { triggerHaptic } from '@/lib/haptics';
import { AmountText } from '@/components/AmountText';
import { BottomSheet } from '@/components/BottomSheet';

export interface GoalTransferRequest {
  goal: Goal;
  mode: 'deposit' | 'withdraw';
}

interface GoalTransferSheetProps {
  isOpen: boolean;
  onClose: () => void;
  transfer: GoalTransferRequest | null;
  safeToSpend: number;
  onCompleted: (message: string) => Promise<void>;
}

const QUICK_DEPOSIT_AMOUNTS = [500, 1000, 5000] as const;

export function GoalTransferSheet({
  isOpen,
  onClose,
  transfer,
  safeToSpend,
  onCompleted,
}: GoalTransferSheetProps) {
  const title = transfer
    ? transfer.mode === 'deposit'
      ? `Пополнить «${transfer.goal.title}»`
      : `Вернуть из «${transfer.goal.title}»`
    : 'Перевод по цели';

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      contentClassName="px-5 pb-7 overflow-y-auto"
    >
      {transfer && (
        <GoalTransferSheetContent
          key={`${transfer.goal.id}-${transfer.mode}-${transfer.goal.saved_amount}`}
          transfer={transfer}
          safeToSpend={safeToSpend}
          onClose={onClose}
          onCompleted={onCompleted}
        />
      )}
    </BottomSheet>
  );
}

function GoalTransferSheetContent({
  transfer,
  safeToSpend,
  onClose,
  onCompleted,
}: {
  transfer: GoalTransferRequest;
  safeToSpend: number;
  onClose: () => void;
  onCompleted: (message: string) => Promise<void>;
}) {
  const { goal, mode } = transfer;
  const isDeposit = mode === 'deposit';
  const currentSaved = Number(goal.saved_amount) || 0;
  const targetAmount = Number(goal.target_amount) || 0;
  const remainingToTarget = Math.max(
    0,
    Math.round((targetAmount - currentSaved) * 100) / 100
  );

  const [amount, setAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedPreview = Number(amount.replace(',', '.').trim());
  const willGoNegative =
    isDeposit &&
    Number.isFinite(parsedPreview) &&
    parsedPreview > 0 &&
    parsedPreview > safeToSpend;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const parsed = Number(amount.replace(',', '.').trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      triggerHaptic('error');
      setError('Введите сумму больше 0');
      return;
    }

    const cleanDelta = Math.round(parsed * 100) / 100;

    if (!isDeposit && cleanDelta > currentSaved) {
      triggerHaptic('error');
      setError(`В копилке доступно только ${formatRub(currentSaved)}`);
      return;
    }

    const nextSaved = isDeposit
      ? Math.round((currentSaved + cleanDelta) * 100) / 100
      : Math.max(0, Math.round((currentSaved - cleanDelta) * 100) / 100);

    setSubmitting(true);

    try {
      const { error: updateError } = await supabase
        .from('goals')
        .update({ saved_amount: nextSaved })
        .eq('id', goal.id);

      if (updateError) throw updateError;

      const msg = isDeposit
        ? `Отложено в «${goal.title}»: ${formatRub(cleanDelta)}`
        : `Возвращено из «${goal.title}»: ${formatRub(cleanDelta)}`;

      await onCompleted(msg);
      onClose();
    } catch (err) {
      console.error('Ошибка перевода по цели:', err);
      triggerHaptic('error');
      setError('Не удалось обновить копилку. Попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {/* Контекст копилки */}
      <div className="mb-4 p-3 rounded-2xl bg-[#F7F6F2] border border-[#E6E4DD] flex items-center justify-between gap-3 text-xs">
        <div>
          <span className="block text-[#71717A]">Сейчас в копилке</span>
          <AmountText
            amount={currentSaved}
            sign="none"
            className="text-sm font-semibold text-[#18181B]"
          />
        </div>

        <div className="text-right">
          <span className="block text-[#71717A]">
            {isDeposit ? 'Свободно сейчас' : 'Цель'}
          </span>
          <AmountText
            amount={isDeposit ? safeToSpend : targetAmount}
            sign={isDeposit ? 'auto' : 'none'}
            className={`text-sm font-semibold ${
              isDeposit && safeToSpend < 0
                ? 'text-[#DC2626]'
                : 'text-[#18181B]'
            }`}
          />
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-xl bg-[#C2410C]/10 border border-[#C2410C]/20 text-xs text-[#C2410C]">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-[#71717A] mb-1">
            {isDeposit ? 'Сумма пополнения (₽)' : 'Сумма возврата (₽)'}
          </label>
          <input
            type="text"
            inputMode="decimal"
            required
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            className="w-full px-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl tabular-nums text-2xl font-semibold text-[#18181B] placeholder:text-[#71717A]/50 focus:outline-none focus:border-[#18181B]"
          />
        </div>

        {/* Быстрые суммы */}
        <div className="flex flex-wrap gap-1.5">
          {isDeposit ? (
            <>
              {QUICK_DEPOSIT_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className="px-3 py-1.5 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-xs font-medium text-[#18181B] hover:border-[#18181B] transition-colors cursor-pointer"
                >
                  +<AmountText amount={preset} sign="none" />
                </button>
              ))}
              {remainingToTarget > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(remainingToTarget))}
                  className="px-3 py-1.5 rounded-xl bg-[#E7F0E9] border border-[#CDE0D2] text-xs font-medium text-[#2E6F40] hover:border-[#2E6F40] transition-colors cursor-pointer"
                >
                  До цели (<AmountText amount={remainingToTarget} sign="none" />)
                </button>
              )}
            </>
          ) : (
            <>
              {QUICK_DEPOSIT_AMOUNTS.filter((v) => v < currentSaved).map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmount(String(preset))}
                    className="px-3 py-1.5 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-xs font-medium text-[#18181B] hover:border-[#18181B] transition-colors cursor-pointer"
                  >
                    <AmountText amount={preset} sign="none" />
                  </button>
                )
              )}
              {currentSaved > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(currentSaved))}
                  className="px-3 py-1.5 rounded-xl bg-[#F7EBE3] border border-[#EFE0D7] text-xs font-medium text-[#C2410C] hover:border-[#C2410C] transition-colors cursor-pointer"
                >
                  Всё (<AmountText amount={currentSaved} sign="none" />)
                </button>
              )}
            </>
          )}
        </div>

        {willGoNegative && (
          <p className="text-[11px] text-[#B45309] bg-[#D97706]/10 border border-[#D97706]/20 rounded-xl px-3 py-2">
            Сумма больше текущего «Свободно» — после пополнения свободный
            остаток уйдёт в минус.
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || !amount.trim()}
          className="w-full py-3 px-4 rounded-xl bg-[#18181B] text-[#FFFFFF] text-sm font-medium hover:bg-[#18181B]/90 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Сохраняем...
            </>
          ) : isDeposit ? (
            'Отложить в цель'
          ) : (
            'Вернуть в «Свободно»'
          )}
        </button>
      </form>
    </div>
  );
}