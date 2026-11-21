# Cashflow Tracker — Техническая спецификация (MVP 2.0)

## Стек и архитектура
- Next.js (App Router), TypeScript, Tailwind CSS
- Supabase (PostgreSQL + Auth + RLS, регистрация новых пользователей отключена)
- Google Gemini API (`@google/genai`) в роуте `POST /api/parse` (защищён проверкой `Authorization: Bearer <token>` через Supabase + лимитами 500 символов / 5 МБ)
- Хостинг: Vercel (ветка `main` — прод v1.0, ветка `v2` — разработка v2.0)

## Дизайн-система (Warm Paper)
- Фон приложения: `#F7F6F2`
- Карточки и шторки: `#FFFFFF`, бордер `#E6E4DD`
- Основной текст: `#18181B`, вторичный текст: `#71717A`
- Акцент доходов / свободного остатка: `#2E6F40`
- Акцент расходов / долгов / предупреждений: `#C2410C`
- Все денежные суммы и даты — шрифт `font-mono` (`tabular-nums`).

## Схема БД (Supabase)
1. `transactions`: `id` (uuid), `type` (`'income' | 'expense'`), `amount` (numeric), `category` (text), `title` (text), `raw_input` (text | null), `input_method` (`'voice' | 'text' | 'manual' | 'obligation'`), `obligation_id` (uuid | null), `created_at` (timestamptz).
2. `obligations`: `id` (uuid), `title` (text), `amount` (numeric), `category` (text), `due_day` (int 1..31), `month_year` (text `'YYYY-MM'`), `is_paid` (boolean), `paid_at` (timestamptz | null).

## Закрытый список категорий (10 шт.)
`Продукты`, `Кафе и рестораны`, `Транспорт`, `Жилье и связь`, `Долги`, `Здоровье и уход`, `Спорт`, `Подписки и сервисы`, `Покупки и развлечения`, `Доходы` (всегда для `type === 'income'`).

## Бэклог MVP 2.0
1. Рефакторинг `DashboardShell.tsx` на модульные компоненты (`MetricsCard`, `HistoryList`, `ObligationsList`, `VoiceDock`).
2. Умная плашка переноса обязательств на следующий месяц (показывается 29–30 числа текущего месяца, если в следующем ещё нет обязательств) + шторка выбора с чекбоксами.
3. Поиск по `title`/`raw_input` + кнопка `Фильтры` со списком категорий на галочках и подсчётом суммы выборки.
4. Страница `/analytics` со сравнением двух произвольных месяцев (по умолчанию: выбранный vs предыдущий):
   - 3 карточки дельт (Расходы, Доходы, Savings Rate %) с переключением `₽` / `%`.
   - График темпа трат день ко дню (Cumulative Burn Rate, 1–31 число).
   - Рейтинг 10 категорий с дельтой MoM и раскрытием топ-3 трат по тапу.
   - Соотношение обязательных платежей (`obligations`) и свободных трат.
5. PWA-манифест (`manifest.json`), иконка приложения и вливание `v2` в `main`.