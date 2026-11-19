# SPEC.md — Personal Cashflow & Obligations Tracker (MVP v1.0)

## 1. Обзор и продуктовый скоуп
Одноэкранное мобильное PWA-приложение для личного учета доходов, расходов и регулярных обязательств с голосовым и текстовым вводом через мультимодальную LLM.

### Входит в MVP v1.0:
- Авторизация одного владельца (Email + Password, публичная регистрация отключена).
- Один главный экран с переключателем месяцев (`← Ноябрь 2026 →`).
- Шапка с 4 метриками: **Свободно** (главный акцент), **Фактический остаток**, **Доходы**, **Расходы**.
- Две вкладки контента: **История** (группировка по дням) и **Обязательства** (список платежей на месяц).
- Нижний док с кнопкой **Микрофона** (голосовой ввод) и **Клавиатуры** (шторка: ИИ-строка или ручная форма).
- Оптимистичное сохранение после ИИ-распознавания + всплывающая плашка «Поправить» на 4 секунды + редактирование/удаление любой операции по тапу.

### Вынесено в v2.0 (не реализовывать сейчас):
- Уведомления (Telegram/Push), графики аналитики по месяцам, мультивалютность, финансовые цели, автоперенос обязательств между месяцами.

---

## 2. Стек технологий ($0 бюджет)
- **Framework:** Next.js (App Router), TypeScript
- **Styling & UI:** Tailwind CSS, shadcn/ui, Lucide Icons
- **Fonts:** Inter / Geist Sans (текст), JetBrains Mono / Geist Mono (все денежные суммы)
- **Database & Auth:** Supabase (PostgreSQL + Supabase Auth + RLS)
- **AI Engine:** Gemini API (`gemini-2.5-flash` или актуальная Flash-модель через `GEMINI_API_KEY` на сервере)
- **Hosting:** Vercel (автодеплой из GitHub + бесплатный HTTPS для работы микрофона)

---

## 3. Дизайн-система: «Warm Paper»
- **Фон страницы:** `#F7F6F2` (теплый молочно-каменный)
- **Карточки и шторки:** `#FFFFFF` с тонкой рамкой `1px solid #E6E4DD`
- **Основной текст:** `#18181B`
- **Вторичный текст / подписи:** `#71717A`
- **Акцент «Свободно» и Доходы:** `#2E6F40` (приглушенный шалфейно-зеленый)
- **Акцент Расходы и Обязательства:** `#C2410C` (терракотовый)
- **Кнопка микрофона:** `#18181B` (в режиме записи пульсирующий `#DC2626`)
- **Принцип компоновки:** Mobile-first (`max-w-md mx-auto`), все формы ввода и редактирования открываются как выезжающие снизу шторки (Bottom Sheets) без перехода на другие URL.

---

## 4. Схема базы данных (PostgreSQL / Supabase)

### Таблица `transactions`
- `id`: `uuid` (Primary Key, `default gen_random_uuid()`)
- `type`: `text` (`'income'` | `'expense'`, NOT NULL)
- `amount`: `numeric(12, 2)` (NOT NULL, строго больше 0)
- `category`: `text` (NOT NULL, значение из закрытого списка)
- `title`: `text` (NOT NULL, короткое название операции)
- `raw_input`: `text` (NULLABLE, исходная фраза пользователя для дебага и evals)
- `input_method`: `text` (`'voice'` | `'text'` | `'obligation'`, NOT NULL)
- `obligation_id`: `uuid` (NULLABLE, Foreign Key → `obligations.id` ON DELETE SET NULL)
- `created_at`: `timestamptz` (NOT NULL, `default now()`)

### Таблица `obligations`
- `id`: `uuid` (Primary Key, `default gen_random_uuid()`)
- `title`: `text` (NOT NULL, например: «Кредит», «Ростелеком», «Мегафон», «Стрижка»)
- `amount`: `numeric(12, 2)` (NOT NULL, строго больше 0)
- `category`: `text` (NOT NULL, значение из закрытого списка)
- `due_day`: `integer` (NOT NULL, число месяца от 1 до 31)
- `month_year`: `text` (NOT NULL, формат `'YYYY-MM'`, например `'2026-11'`)
- `is_paid`: `boolean` (NOT NULL, `default false`)
- `paid_at`: `timestamptz` (NULLABLE)

### Закрытый справочник категорий (10 шт.)
1. `Продукты`
2. `Кафе и рестораны`
3. `Транспорт`
4. `Жилье и связь`
5. `Долги`
6. `Здоровье и уход`
7. `Спорт`
8. `Подписки и сервисы`
9. `Покупки и развлечения`
10. `Доходы`

### Безопасность (RLS)
- На обеих таблицах включен `ROW LEVEL SECURITY`.
- Политика доступа: `auth.role() = 'authenticated'` на `SELECT`, `INSERT`, `UPDATE`, `DELETE`.

---

## 5. Детерминированная финансовая логика
Все вычисления выполняются только в коде/SQL на основе данных выбранного месяца (`YYYY-MM`):

1. `Доходы` = сумма `transactions.amount`, где `type = 'income'`.
2. `Расходы` = сумма `transactions.amount`, где `type = 'expense'`.
3. `Фактический остаток` = `Доходы - Расходы`.
4. `Неоплаченные обязательства` = сумма `obligations.amount`, где `month_year = текущий_период` и `is_paid = false`.
5. `Свободно (Safe-to-Spend)` = `Фактический остаток - Неоплаченные обязательства`.

### Атомарная работа с обязательствами:
- **Оплата:** при нажатии «Оплатить» создается запись в `transactions` (`type = 'expense'`, `input_method = 'obligation'`, `obligation_id = id`) и обновляется `obligations` (`is_paid = true`, `paid_at = now()`).
- **Отмена/удаление:** при удалении транзакции, у которой заполнено поле `obligation_id`, связанная запись в `obligations` автоматически возвращается в статус `is_paid = false`, `paid_at = null`.

---

## 6. Контракт ИИ-пайплайна (`POST /api/parse`)
Серверный роут Next.js принимает `FormData` (аудиофайл `audio` или строку `text` + текущую дату клиента `currentDate` в формате `YYYY-MM-DD`).

### Системные правила для Gemini API (`responseSchema` / Strict JSON):
- Возвращать строго JSON структуры:
  ```json
  {
    "transactions": [
      {
        "type": "expense",
        "amount": 350,
        "category": "Кафе и рестораны",
        "title": "Кофе",
        "date_offset_days": 0
      }
    ],
    "error": null
  }