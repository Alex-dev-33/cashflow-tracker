'use client';

import { LogOut, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface DashboardShellProps {
  userEmail: string;
}

export function DashboardShell({ userEmail }: DashboardShellProps) {
  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#18181B]">
      <div className="max-w-md mx-auto min-h-screen flex flex-col px-4 pt-5 pb-24">
        {/* Верхняя панель */}
        <header className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-[#18181B]">
              Cashflow
            </h1>
            <p className="text-xs text-[#71717A]">{userEmail}</p>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            title="Выйти из аккаунта"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFFFF] border border-[#E6E4DD] text-xs font-medium text-[#71717A] hover:text-[#18181B] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Выйти
          </button>
        </header>

        {/* Превью палитры Warm Paper и статуса подключения */}
        <section className="bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[#2E6F40]">
            <CheckCircle2 className="w-4 h-4" />
            <span>Сессия Supabase Auth активна</span>
          </div>

          <div>
            <span className="text-xs uppercase tracking-wider text-[#71717A]">
              Свободно (превью стиля)
            </span>
            <div className="font-mono text-3xl font-semibold text-[#2E6F40] mt-1">
              0 ₽
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E6E4DD]">
            <div>
              <span className="block text-[11px] text-[#71717A]">Остаток</span>
              <span className="font-mono text-sm font-medium text-[#18181B]">
                0 ₽
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#71717A]">Доходы</span>
              <span className="font-mono text-sm font-medium text-[#2E6F40]">
                +0 ₽
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#71717A]">Расходы</span>
              <span className="font-mono text-sm font-medium text-[#C2410C]">
                −0 ₽
              </span>
            </div>
          </div>
        </section>

        <div className="mt-4 bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl p-4 text-xs text-[#71717A] leading-relaxed">
          Каркас главного экрана в палитре <strong className="text-[#18181B]">Warm Paper</strong> готов. На следующем этапе подключим сюда переключатель месяцев, реальные данные из таблиц <code className="text-[#18181B]">transactions</code> и <code className="text-[#18181B]">obligations</code>, а также ручной ввод и оплату обязательств.
        </div>
      </div>
    </div>
  );
}