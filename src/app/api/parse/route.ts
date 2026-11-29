import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import { CATEGORIES, type Category, type TransactionType } from '@/types/database';
import { normalizeTag, normalizeTags } from '@/lib/tags';

export const maxDuration = 60;

interface ParsedTransactionDTO {
  type: TransactionType;
  amount: number;
  category: Category;
  title: string;
  date_offset_days: number;
  tags: string[];
}

interface ParseResponseDTO {
  transactions: ParsedTransactionDTO[];
  transcript: string | null;
  error: string | null;
}

const MODEL_CANDIDATES = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
] as const;

const MODEL_TIMEOUT_MS = 40000;
const FALLBACK_DELAY_MS = 1500;
const PER_ATTEMPT_CAP_MS = 14000;
const TOTAL_BUDGET_MS = 45000;
const MIN_ATTEMPT_BUDGET_MS = 5000;
const MAX_TEXT_LENGTH = 500;
const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // 5 МБ

const RETRY_PLAN = [
  { model: MODEL_CANDIDATES[0], delayBeforeMs: 0 },
  { model: MODEL_CANDIDATES[1], delayBeforeMs: FALLBACK_DELAY_MS },
  { model: MODEL_CANDIDATES[1], delayBeforeMs: 2000 },
] as const;

const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    transactions: {
      type: Type.ARRAY,
      description: 'Список распознанных операций (может быть несколько из одной фразы)',
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            enum: ['income', 'expense'],
            description: 'income (доход) или expense (расход)',
          },
          amount: {
            type: Type.NUMBER,
            description: 'Сумма в рублях (> 0)',
          },
          category: {
            type: Type.STRING,
            enum: [...CATEGORIES],
            description: 'Одна из 10 категорий списка',
          },
          title: {
            type: Type.STRING,
            description: 'Короткое название с заглавной буквы (1–3 слова), без суммы и без тегов',
          },
          date_offset_days: {
            type: Type.INTEGER,
            description: '0 — сегодня, -1 — вчера, -2 — позавчера',
          },
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Опциональные теги в нижнем регистре без символа #, только если пользователь явно указал их (#тег или «с тегом ...»); общий тег в конце/начале фразы применяется ко всем операциям',
          },
        },
        required: ['type', 'amount', 'category', 'title', 'date_offset_days', 'tags'],
      },
    },
    transcript: {
      type: Type.STRING,
      nullable: true,
      description: 'Расшифровка речи или исходный текст',
    },
    error: {
      type: Type.STRING,
      nullable: true,
      description: 'Причина на русском, если операция или сумма не распознаны; иначе null',
    },
  },
  required: ['transactions', 'transcript', 'error'],
};

function buildSystemPrompt(currentDate: string): string {
  return `Извлеки все доходы и расходы из текста или аудио (дата: ${currentDate}) в JSON по схеме.
Правила:
- Несколько операций в одной фразе разбивай на отдельные элементы массива transactions. Для каждой операции определяй категорию и дату НЕЗАВИСИМО от соседних операций.
- Сленг и сокращения сумм: сотка=100, пятихатка=500, косарь=1000, полторашка=1500, 2.5к=2500, 15к=15000.
- Категории строго из списка:
  - Продукты (супермаркет, еда домой, Пятёрочка, Магнит, Лента, рынок)
  - Кафе и рестораны (кофе, столовая, ресторан, фастфуд, доставка готовой еды)
  - Транспорт (такси, автобус, метро, бензин, билеты)
  - Жилье и связь (аренда, ЖКХ, интернет, мобильная связь)
  - Долги (кредит, рассрочка, возврат долга)
  - Здоровье и уход (стрижка, барбершоп, аптека, врачи, косметика)
  - Спорт (зал, волейбол, бассейн, абонемент, спортпит)
  - Подписки и сервисы (Яндекс Плюс, VPN, Telegram Premium, софт)
  - Покупки и развлечения (одежда, Ozon/WB, кино, бары, клубы, стриптиз-клуб, вечеринки, подарки, техника)
  - Доходы (зарплата, аванс, стипендия, кэшбэк, перевод в плюс)
- Не подменяй сленговые слова похожими по написанию: например, «стрипуха» — это ночной клуб / развлечение (категория «Покупки и развлечения», title: «Клуб» или «Стриптиз-клуб»), а не «Стрижка».
- Для type="income" всегда ставь category="Доходы".
- date_offset_days: 0 (сегодня/не указано), -1 (вчера), -2 (позавчера).
- tags:
  - Извлекай теги ТОЛЬКО если пользователь явно указал хэштег (#поездка, #ремонт) или произнёс «тег ...», «с тегом ...», «хэштег ...». Не придумывай теги от себя: если теги не упомянуты — возвращай [].
  - ВАЖНО: если пользователь указал общий тег в конце или в начале фразы с несколькими операциями (например: «Кофе 150 и такси 1500 #поездкаекб» или «#отпуск билеты 5000 и отель 12000»), применяй этот тег ко ВСЕМ операциям этой фразы. Привязывай теги к отдельным операциям только если для разных операций явно указаны разные теги.
  - Возвращай слова в нижнем регистре без символа #.
- title: чистое короткое название без суммы и без упоминания тега (например: «Кофе», «Стрижка», «Продукты»).
- Если нет суммы или финансовой операции — верни transactions: [] и пояснение в error.`;
}

function applySharedPhraseTags(
  transactions: ParsedTransactionDTO[],
  sourceText: string | null
): ParsedTransactionDTO[] {
  if (transactions.length <= 1) return transactions;

  const sharedTags: string[] = [];

  if (sourceText) {
    const trimmed = sourceText.trim();

    const trailingMatch = trimmed.match(
      /(?:^|\s)((?:#[a-zа-яё0-9_-]+(?:\s+|,\s*)?)+)[.!?;]*$/i
    );
    if (trailingMatch?.[1]) {
      const extracted = trailingMatch[1].match(/#[a-zа-яё0-9_-]+/gi) ?? [];
      for (const rawTag of extracted) {
        const clean = normalizeTag(rawTag);
        if (clean) sharedTags.push(clean);
      }
    }

    const leadingMatch = trimmed.match(
      /^((?:#[a-zа-яё0-9_-]+(?:\s+|,\s*)?)+)/i
    );
    if (leadingMatch?.[1]) {
      const extracted = leadingMatch[1].match(/#[a-zа-яё0-9_-]+/gi) ?? [];
      for (const rawTag of extracted) {
        const clean = normalizeTag(rawTag);
        if (clean) sharedTags.push(clean);
      }
    }
  }

  if (sharedTags.length === 0) {
    const lastIdx = transactions.length - 1;
    const onlyLastHasTags =
      transactions[lastIdx].tags.length > 0 &&
      transactions.slice(0, lastIdx).every((tx) => tx.tags.length === 0);

    if (onlyLastHasTags) {
      sharedTags.push(...transactions[lastIdx].tags);
    } else {
      const onlyFirstHasTags =
        transactions[0].tags.length > 0 &&
        transactions.slice(1).every((tx) => tx.tags.length === 0);

      if (onlyFirstHasTags && sourceText) {
        const lower = sourceText.trim().toLowerCase();
        if (
          lower.startsWith('#') ||
          lower.startsWith('тег ') ||
          lower.startsWith('хэштег ') ||
          lower.startsWith('хештег ')
        ) {
          sharedTags.push(...transactions[0].tags);
        }
      }
    }
  }

  const normalizedShared = normalizeTags(sharedTags);
  if (normalizedShared.length === 0) return transactions;

  return transactions.map((tx) => ({
    ...tx,
    tags: normalizeTags([...tx.tags, ...normalizedShared]),
  }));
}

async function verifySupabaseAuth(req: NextRequest): Promise<boolean> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!token || !supabaseUrl || !supabaseKey) {
    return false;
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const { data, error } = await supabase.auth.getUser(token);
  return !error && Boolean(data.user);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('MODEL_TIMEOUT'));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function isNetworkOrTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  if (
    msg.includes('model_timeout') ||
    msg.includes('fetch failed') ||
    msg.includes('socket') ||
    msg.includes('econnreset') ||
    msg.includes('aborted')
  ) {
    return true;
  }
  const cause = (err as Error & { cause?: unknown }).cause;
  if (cause instanceof Error) {
    const causeMsg = cause.message.toLowerCase();
    return (
      causeMsg.includes('other side closed') ||
      causeMsg.includes('socket') ||
      causeMsg.includes('econnreset') ||
      causeMsg.includes('etimedout')
    );
  }
  return false;
}

function getApiErrorStatus(err: unknown): number | null {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === 'number') return status;
  }
  if (err instanceof Error) {
    if (
      err.message.includes('"code":503') ||
      err.message.includes('UNAVAILABLE') ||
      err.message.includes('OVERLOADED')
    ) {
      return 503;
    }
    if (
      err.message.includes('"code":500') ||
      err.message.includes('INTERNAL')
    ) {
      return 500;
    }
    if (err.message.includes('"code":502')) return 502;
    if (err.message.includes('"code":504')) return 504;
    if (
      err.message.includes('"code":429') ||
      err.message.includes('RESOURCE_EXHAUSTED')
    ) {
      return 429;
    }
    if (
      err.message.includes('"code":404') ||
      err.message.includes('NOT_FOUND')
    ) {
      return 404;
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  const requestStartedAt = Date.now();

  try {
    const isAuthorized = await verifySupabaseAuth(req);
    if (!isAuthorized) {
      return NextResponse.json<ParseResponseDTO>(
        {
          transactions: [],
          transcript: null,
          error: 'Требуется авторизация',
        },
        { status: 401 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json<ParseResponseDTO>(
        {
          transactions: [],
          transcript: null,
          error: 'На сервере не настроен GEMINI_API_KEY',
        },
        { status: 500 }
      );
    }

    const formData = await req.formData();
    const audioEntry = formData.get('audio');
    const textEntry = formData.get('text');
    const currentDateEntry = formData.get('currentDate');

    const currentDate =
      typeof currentDateEntry === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(currentDateEntry)
        ? currentDateEntry
        : new Date().toISOString().slice(0, 10);

    const hasAudio = audioEntry instanceof Blob && audioEntry.size > 0;
    const rawText = typeof textEntry === 'string' ? textEntry.trim() : '';

    if (!hasAudio && !rawText) {
      return NextResponse.json<ParseResponseDTO>(
        {
          transactions: [],
          transcript: null,
          error: 'Передайте текст или аудиозапись для распознавания',
        },
        { status: 400 }
      );
    }

    if (rawText.length > MAX_TEXT_LENGTH) {
      return NextResponse.json<ParseResponseDTO>(
        {
          transactions: [],
          transcript: null,
          error: `Текст слишком длинный (максимум ${MAX_TEXT_LENGTH} символов)`,
        },
        { status: 400 }
      );
    }

    if (hasAudio && audioEntry.size > MAX_AUDIO_BYTES) {
      return NextResponse.json<ParseResponseDTO>(
        {
          transactions: [],
          transcript: null,
          error: 'Аудиозапись слишком большая (максимум 5 МБ)',
        },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    const contentParts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [];

    if (hasAudio) {
      const arrayBuffer = await audioEntry.arrayBuffer();
      const base64Audio = Buffer.from(arrayBuffer).toString('base64');
      const cleanMimeType = (audioEntry.type || 'audio/webm').split(';')[0].trim();

      contentParts.push({
        inlineData: {
          mimeType: cleanMimeType || 'audio/webm',
          data: base64Audio,
        },
      });
      contentParts.push({
        text: `Расшифруй аудио и извлеки операции. Дата: ${currentDate}.`,
      });
    } else {
      contentParts.push({
        text: `Фраза: "${rawText}". Дата: ${currentDate}.`,
      });
    }

    const callModel = (model: string, timeoutMs: number) =>
      withTimeout(
        ai.models.generateContent({
          model,
          contents: contentParts,
          config: {
            systemInstruction: buildSystemPrompt(currentDate),
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
            temperature: 0.1,
          },
        }),
        timeoutMs
      );

    type GenerateResult = Awaited<ReturnType<typeof callModel>>;
    let response: GenerateResult | null = null;
    let lastError: unknown = null;
    const notFoundModels = new Set<string>();

    for (let i = 0; i < RETRY_PLAN.length; i++) {
      const step = RETRY_PLAN[i];

      if (notFoundModels.has(step.model)) {
        continue;
      }

      if (step.delayBeforeMs > 0) {
        const remainingBeforeDelay =
          TOTAL_BUDGET_MS - (Date.now() - requestStartedAt);
        if (remainingBeforeDelay <= step.delayBeforeMs + MIN_ATTEMPT_BUDGET_MS) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, step.delayBeforeMs));
      }

      const remainingBudget = TOTAL_BUDGET_MS - (Date.now() - requestStartedAt);
      if (remainingBudget < MIN_ATTEMPT_BUDGET_MS) {
        break;
      }

      const attemptTimeoutMs = Math.min(
        MODEL_TIMEOUT_MS,
        PER_ATTEMPT_CAP_MS,
        remainingBudget
      );
      const attemptStartedAt = Date.now();

      try {
        response = await callModel(step.model, attemptTimeoutMs);
        break;
      } catch (err) {
        lastError = err;
        const status = getApiErrorStatus(err);
        const durationMs = Date.now() - attemptStartedAt;

        console.warn(
          `[parse] attempt ${i + 1}/${RETRY_PLAN.length} failed: model=${step.model} status=${status ?? 'network'} duration=${durationMs}ms`
        );

        if (status === 404) {
          notFoundModels.add(step.model);
        }

        const canRetry =
          status === 500 ||
          status === 502 ||
          status === 503 ||
          status === 504 ||
          status === 429 ||
          status === 404 ||
          isNetworkOrTimeoutError(err);

        if (!canRetry) {
          throw err;
        }
      }
    }

    if (!response) {
      throw lastError ?? new Error('Не удалось получить ответ от моделей Gemini');
    }

    const responseText = response.text;
    if (!responseText) {
      return NextResponse.json<ParseResponseDTO>(
        {
          transactions: [],
          transcript: rawText || null,
          error: 'Модель вернула пустой ответ. Попробуйте ещё раз.',
        },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(responseText) as Partial<ParseResponseDTO>;
    const validCategories = new Set<string>(CATEGORIES);

    const parsedTranscript =
      typeof parsed.transcript === 'string' && parsed.transcript.trim()
        ? parsed.transcript.trim()
        : rawText || null;

    const rawTransactions: ParsedTransactionDTO[] = Array.isArray(parsed.transactions)
      ? parsed.transactions
          .filter(
            (item) =>
              item &&
              (item.type === 'income' || item.type === 'expense') &&
              typeof item.amount === 'number' &&
              Number.isFinite(item.amount) &&
              item.amount > 0 &&
              typeof item.title === 'string' &&
              item.title.trim().length > 0
          )
          .map((item) => {
            const safeCategory: Category =
              item.type === 'income'
                ? 'Доходы'
                : validCategories.has(item.category)
                  ? (item.category as Category)
                  : 'Покупки и развлечения';

            const safeOffset =
              typeof item.date_offset_days === 'number' &&
              Number.isFinite(item.date_offset_days)
                ? Math.trunc(item.date_offset_days)
                : 0;

            return {
              type: item.type,
              amount: Math.round(item.amount * 100) / 100,
              category: safeCategory,
              title: item.title.trim(),
              date_offset_days: safeOffset,
              tags: normalizeTags(item.tags),
            };
          })
      : [];

    const cleanTransactions = applySharedPhraseTags(
      rawTransactions,
      rawText || parsedTranscript
    );

    return NextResponse.json<ParseResponseDTO>({
      transactions: cleanTransactions,
      transcript: parsedTranscript,
      error:
        typeof parsed.error === 'string' && parsed.error.trim()
          ? parsed.error.trim()
          : cleanTransactions.length === 0
            ? 'Не удалось распознать сумму или операцию'
            : null,
    });
  } catch (err) {
    console.error('Ошибка в POST /api/parse:', err);

    if (isNetworkOrTimeoutError(err)) {
      return NextResponse.json<ParseResponseDTO>(
        {
          transactions: [],
          transcript: null,
          error: 'Сбой соединения с Google API (таймаут VPN/сети). Попробуйте ещё раз.',
        },
        { status: 504 }
      );
    }

    const status = getApiErrorStatus(err);
    if (status === 503) {
      return NextResponse.json<ParseResponseDTO>(
        {
          transactions: [],
          transcript: null,
          error: 'Серверы Google временно перегружены. Попробуйте ещё раз через пару секунд.',
        },
        { status: 503 }
      );
    }

    if (status === 429) {
      return NextResponse.json<ParseResponseDTO>(
        {
          transactions: [],
          transcript: null,
          error: 'Превышен лимит запросов к Gemini API. Подождите минуту.',
        },
        { status: 429 }
      );
    }

    const message =
      err instanceof Error ? err.message : 'Внутренняя ошибка сервера при разборе ИИ';

    return NextResponse.json<ParseResponseDTO>(
      {
        transactions: [],
        transcript: null,
        error: `Ошибка ИИ-сервиса: ${message}`,
      },
      { status: 500 }
    );
  }
}