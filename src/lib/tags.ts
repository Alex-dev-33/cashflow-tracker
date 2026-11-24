const MAX_TAGS_PER_TX = 5;
const MAX_TAG_LENGTH = 24;

/** Очищает один тег: нижний регистр, без #, пробелов и лишних символов */
export function normalizeTag(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/\s+/g, '_')
    .replace(/[^a-zа-яё0-9_-]/gi, '')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, MAX_TAG_LENGTH);

  return cleaned;
}

/** Очищает массив тегов, убирает дубли и ограничивает количество */
export function normalizeTags(input: unknown): string[] {
  if (!Array.isArray(input)) return [];

  const result: string[] = [];
  const seen = new Set<string>();

  for (const item of input) {
    if (typeof item !== 'string') continue;
    const tag = normalizeTag(item);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    result.push(tag);
    if (result.length >= MAX_TAGS_PER_TX) break;
  }

  return result;
}

/** Разбирает пользовательский ввод вида "#отпуск, подарки ремонт" в массив чистых тегов */
export function parseTagsInput(raw: string): string[] {
  if (!raw.trim()) return [];
  return normalizeTags(raw.split(/[\s,;]+/));
}