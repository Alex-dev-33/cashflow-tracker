'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  LogOut,
  Mail,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { triggerHaptic } from '@/lib/haptics';
import { BottomSheet } from '@/components/BottomSheet';

interface AccountSheetProps {
  isOpen: boolean;
  onClose: () => void;
  userEmail: string;
  onSignOut: () => Promise<void>;
  onDataCleared: () => Promise<void>;
}

const DEMO_EMAIL = (process.env.NEXT_PUBLIC_DEMO_EMAIL?.trim() ?? '').toLowerCase();

export function AccountSheet({
  isOpen,
  onClose,
  userEmail,
  onSignOut,
  onDataCleared,
}: AccountSheetProps) {
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDemo = Boolean(DEMO_EMAIL && userEmail.toLowerCase() === DEMO_EMAIL);
  const busy = clearing || signingOut;

  const handleClose = () => {
    if (busy) return;
    setConfirmingClear(false);
    setError(null);
    onClose();
  };

  const handleSignOutClick = async () => {
    if (busy) return;
    setSigningOut(true);
    setError(null);
    try {
      await onSignOut();
    } catch (err) {
      console.error('Ошибка выхода:', err);
      triggerHaptic('error');
      setError('Не удалось выйти из аккаунта.');
      setSigningOut(false);
    }
  };

  const handleConfirmClear = async () => {
    if (busy) return;
    setClearing(true);
    setError(null);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const userId = session?.user?.id;
      if (!userId) {
        throw new Error('Сессия истекла. Войдите заново.');
      }

      // Сначала удаляем транзакции (у них FK на obligations), затем сами обязательства
      const { error: txError } = await supabase
        .from('transactions')
        .delete()
        .eq('user_id', userId);

      if (txError) throw txError;

      const { error: obError } = await supabase
        .from('obligations')
        .delete()
        .eq('user_id', userId);

      if (obError) throw obError;

      triggerHaptic('light');
      setConfirmingClear(false);
      await onDataCleared();
      onClose();
    } catch (err) {
      console.error('Ошибка очистки данных:', err);
      triggerHaptic('error');
      setError('Не удалось очистить данные. Попробуйте ещё раз.');
    } finally {
      setClearing(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={handleClose}
      title="Аккаунт"
      closeLabel="Закрыть настройки аккаунта"
      contentClassName="px-5 pb-7 overflow-y-auto"
    >
      <div className="space-y-4">
        {/* Информация о текущем аккаунте */}
        <div className="p-3.5 rounded-2xl bg-[#F7F6F2] border border-[#E6E4DD] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#FFFFFF] border border-[#E6E4DD] text-[#57534E] flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <span className="block text-[11px] text-[#71717A]">
                Вы вошли как
              </span>
              <span className="block text-sm font-medium text-[#18181B] truncate">
                {userEmail}
              </span>
            </div>
          </div>

          {isDemo && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E7F0E9] text-[#2E6F40] text-[11px] font-semibold shrink-0">
              <Sparkles className="w-3 h-3" />
              Демо
            </span>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#C2410C]/10 border border-[#C2410C]/20 text-xs text-[#C2410C]">
            {error}
          </div>
        )}

        {/* Выход из аккаунта */}
        <button
          type="button"
          disabled={busy}
          onClick={handleSignOutClick}
          className="w-full py-3 px-4 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-sm font-medium text-[#18181B] hover:border-[#18181B] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          {signingOut ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Выходим...
            </>
          ) : (
            <>
              <LogOut className="w-4 h-4 text-[#71717A]" />
              Выйти из аккаунта
            </>
          )}
        </button>

        {/* Опасная зона: полная очистка истории и обязательств */}
        <div className="pt-3 border-t border-[#F2EFE8]">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.07em] text-[#71717A] mb-2">
            Управление данными
          </span>

          {!confirmingClear ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setError(null);
                setConfirmingClear(true);
              }}
              className="w-full py-3 px-4 rounded-xl bg-[#DC2626]/[0.07] border border-[#DC2626]/20 text-sm font-medium text-[#DC2626] hover:bg-[#DC2626]/[0.12] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Очистить историю и обязательства
            </button>
          ) : (
            <div className="p-3.5 rounded-2xl bg-[#DC2626]/[0.06] border border-[#DC2626]/25 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed text-[#18181B]">
                  <p className="font-semibold text-[#DC2626]">
                    Удалить все операции и обязательства?
                  </p>
                  <p className="text-[#71717A] mt-0.5">
                    Вся история и все обязательства за все месяцы будут удалены
                    безвозвратно. Копилки во вкладке «Цели» останутся.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => setConfirmingClear(false)}
                  className="py-2.5 px-3 rounded-xl bg-[#FFFFFF] border border-[#E6E4DD] text-xs font-medium text-[#18181B] hover:border-[#18181B] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Отмена
                </button>

                <button
                  type="button"
                  disabled={clearing}
                  onClick={handleConfirmClear}
                  className="py-2.5 px-3 rounded-xl bg-[#DC2626] text-[#FFFFFF] text-xs font-semibold hover:bg-[#B91C1C] disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {clearing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Удаляем...
                    </>
                  ) : (
                    'Да, удалить всё'
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}