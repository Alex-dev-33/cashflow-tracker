'use client';

import { useState, FormEvent } from 'react';
import { Lock, Mail, Loader2, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';

const DEMO_EMAIL = process.env.NEXT_PUBLIC_DEMO_EMAIL?.trim() ?? '';
const DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD?.trim() ?? '';
const HAS_DEMO_ACCOUNT = Boolean(DEMO_EMAIL && DEMO_PASSWORD);

export function AuthForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBusy = loading || demoLoading;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isBusy) return;

    setLoading(true);
    setError(null);

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (signInError) {
      setError('Неверный email или пароль. Проверьте данные и попробуйте снова.');
      setLoading(false);
    }
  };

  const handleDemoSignIn = async () => {
    if (!HAS_DEMO_ACCOUNT || isBusy) return;

    setDemoLoading(true);
    setError(null);

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    });

    if (signInError) {
      setError('Не удалось войти в демо-аккаунт. Попробуйте ещё раз.');
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#18181B] flex flex-col justify-center px-4">
      <div className="w-full max-w-md mx-auto">
        <div className="mb-6 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#FFFFFF] border border-[#E8E5DC] mb-3">
            <Lock className="w-5 h-5 text-[#18181B]" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#18181B]">
            Cashflow
          </h1>
          <p className="text-sm text-[#71717A] mt-1">
            Личный учет финансов и обязательств
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-3xl p-6 space-y-4">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-[#C2410C]/10 border border-[#C2410C]/20 text-sm text-[#C2410C]">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="block text-xs font-medium uppercase tracking-wider text-[#71717A] mb-1.5"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  disabled={isBusy}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl text-sm text-[#18181B] placeholder:text-[#71717A]/60 focus:outline-none focus:border-[#18181B] transition-colors disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-medium uppercase tracking-wider text-[#71717A] mb-1.5"
              >
                Пароль
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  disabled={isBusy}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl text-sm text-[#18181B] placeholder:text-[#71717A]/60 focus:outline-none focus:border-[#18181B] transition-colors disabled:opacity-60"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="w-full py-3 px-4 rounded-xl bg-[#18181B] text-[#FFFFFF] text-sm font-medium hover:bg-[#18181B]/90 disabled:opacity-50 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Входим...
                </>
              ) : (
                'Войти'
              )}
            </button>
          </form>

          {HAS_DEMO_ACCOUNT && (
            <>
              <div className="relative flex items-center py-0.5">
                <div className="flex-1 border-t border-[#EFECE4]" />
                <span className="px-3 text-[11px] uppercase tracking-wider text-[#71717A]">
                  или
                </span>
                <div className="flex-1 border-t border-[#EFECE4]" />
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={handleDemoSignIn}
                className="w-full py-3 px-4 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-[#18181B] text-sm font-medium hover:border-[#18181B] disabled:opacity-50 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {demoLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#2E6F40]" />
                    Открываем демо...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#2E6F40]" />
                    Войти в демо-аккаунт
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}