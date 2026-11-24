'use client';

import { useMemo, useState } from 'react';
import {
  Check,
  ReceiptText,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  type Category,
  type Transaction,
} from '@/types/database';
import { formatDayHeader, toDateInputValue } from '@/lib/format';
import { getCategoryMeta } from '@/lib/categories';
import { AmountText } from '@/components/AmountText';
import { BottomSheet } from '@/components/BottomSheet';
import { SwipeableTransactionRow } from '@/components/SwipeableTransactionRow';

type TypeFilter = 'all' | 'expense' | 'income';

interface HistoryListProps {
  transactions: Transaction[];
  onEditTransaction: (tx: Transaction) => void;
  onRepeatTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
}

const EXPENSE_CATEGORIES = CATEGORIES.filter((c) => c !== 'Доходы');

const timeFormatter = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
});

function formatTxTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return timeFormatter.format(date);
}

function pluralizeOperations(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'операций';
  if (mod10 === 1) return 'операция';
  if (mod10 >= 2 && mod10 <= 4) return 'операции';
  return 'операций';
}

export function HistoryList({
  transactions,
  onEditTransaction,
  onRepeatTransaction,
  onDeleteTransaction,
}: HistoryListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [selectedCategories, setSelectedCategories] = useState<Category[]>([]);
  const [selectedIncomeTitles, setSelectedIncomeTitles] = useState<string[]>(
    []
  );
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);

  // Состояние шторки фильтров (черновик до нажатия «Применить»)
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [draftType, setDraftType] = useState<TypeFilter>('all');
  const [draftCategories, setDraftCategories] = useState<Category[]>([]);
  const [draftIncomeTitles, setDraftIncomeTitles] = useState<string[]>([]);
  const [draftTags, setDraftTags] = useState<string[]>([]);

  // Уникальные источники дохода текущего месяца (по названию операции)
  const availableIncomeTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const tx of transactions) {
      if (tx.type !== 'income') continue;
      const clean = tx.title.trim();
      const key = clean.toLowerCase();
      if (clean && !map.has(key)) {
        map.set(key, clean);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'ru'));
  }, [transactions]);

  // Уникальные #теги текущего месяца
  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      for (const tag of tx.tags ?? []) {
        if (tag) set.add(tag);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ru'));
  }, [transactions]);

  // Считаем, сколько операций делят одну и ту же исходную ИИ-фразу
  const rawInputCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tx of transactions) {
      const raw = tx.raw_input?.trim().toLowerCase();
      if (!raw) continue;
      counts.set(raw, (counts.get(raw) ?? 0) + 1);
    }
    return counts;
  }, [transactions]);

  const activeFiltersCount =
    (typeFilter !== 'all' ? 1 : 0) +
    (typeFilter === 'income'
      ? selectedIncomeTitles.length
      : selectedCategories.length) +
    selectedTags.length;

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const hasActiveSearchOrFilter =
    trimmedQuery.length > 0 || activeFiltersCount > 0;

  const filteredTransactions = useMemo(() => {
    const categorySet = new Set<Category>(selectedCategories);
    const incomeTitleSet = new Set<string>(
      selectedIncomeTitles.map((t) => t.toLowerCase())
    );
    const tagSet = new Set<string>(selectedTags);
    const normalizedTagQuery = trimmedQuery.replace(/^#+/, '');

    return transactions.filter((tx) => {
      const txTags = tx.tags ?? [];

      if (typeFilter !== 'all' && tx.type !== typeFilter) {
        return false;
      }

      if (typeFilter === 'income') {
        if (
          incomeTitleSet.size > 0 &&
          !incomeTitleSet.has(tx.title.trim().toLowerCase())
        ) {
          return false;
        }
      } else if (categorySet.size > 0 && !categorySet.has(tx.category)) {
        return false;
      }

      if (tagSet.size > 0 && !txTags.some((tag) => tagSet.has(tag))) {
        return false;
      }

      if (trimmedQuery) {
        const titleMatch = tx.title.toLowerCase().includes(trimmedQuery);
        const categoryMatch = tx.category.toLowerCase().includes(trimmedQuery);
        const tagMatch =
          normalizedTagQuery.length > 0 &&
          txTags.some((tag) => tag.toLowerCase().includes(normalizedTagQuery));
        const rawNorm = tx.raw_input?.trim().toLowerCase();
        const rawMatch = Boolean(
          rawNorm &&
            rawInputCounts.get(rawNorm) === 1 &&
            rawNorm.includes(trimmedQuery)
        );
        if (!titleMatch && !categoryMatch && !tagMatch && !rawMatch) {
          return false;
        }
      }

      return true;
    });
  }, [
    transactions,
    typeFilter,
    selectedCategories,
    selectedIncomeTitles,
    selectedTags,
    trimmedQuery,
    rawInputCounts,
  ]);

  const filteredNetTotal = useMemo(() => {
    let total = 0;
    for (const tx of filteredTransactions) {
      const amount = Number(tx.amount) || 0;
      total += tx.type === 'income' ? amount : -amount;
    }
    return Math.round(total * 100) / 100;
  }, [filteredTransactions]);

  const groupedTransactions = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    for (const tx of filteredTransactions) {
      const dayKey = toDateInputValue(tx.created_at);
      const list = groups.get(dayKey);
      if (list) {
        list.push(tx);
      } else {
        groups.set(dayKey, [tx]);
      }
    }
    return Array.from(groups.entries());
  }, [filteredTransactions]);

  const visibleCategories =
    draftType === 'expense' ? EXPENSE_CATEGORIES : CATEGORIES;

  const openFilterSheet = () => {
    setOpenSwipeId(null);
    setDraftType(typeFilter);
    setDraftCategories([...selectedCategories]);
    setDraftIncomeTitles([...selectedIncomeTitles]);
    setDraftTags([...selectedTags]);
    setFilterSheetOpen(true);
  };

  const handleDraftTypeChange = (nextType: TypeFilter) => {
    setDraftType(nextType);
    if (nextType === 'expense') {
      setDraftCategories((prev) => prev.filter((c) => c !== 'Доходы'));
      setDraftIncomeTitles([]);
    } else if (nextType === 'income') {
      setDraftCategories([]);
    } else {
      setDraftIncomeTitles([]);
    }
  };

  const toggleDraftCategory = (category: Category) => {
    setDraftCategories((prev) =>
      prev.includes(category)
        ? prev.filter((c) => c !== category)
        : [...prev, category]
    );
  };

  const toggleDraftIncomeTitle = (title: string) => {
    setDraftIncomeTitles((prev) =>
      prev.includes(title) ? prev.filter((t) => t !== title) : [...prev, title]
    );
  };

  const toggleDraftTag = (tag: string) => {
    setDraftTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleApplyFilters = () => {
    setTypeFilter(draftType);
    if (draftType === 'income') {
      setSelectedCategories([]);
      setSelectedIncomeTitles(draftIncomeTitles);
    } else {
      setSelectedCategories(
        draftType === 'expense'
          ? draftCategories.filter((c) => c !== 'Доходы')
          : draftCategories
      );
      setSelectedIncomeTitles([]);
    }
    setSelectedTags(draftTags);
    setFilterSheetOpen(false);
  };

  const handleResetFiltersInSheet = () => {
    setDraftType('all');
    setDraftCategories([]);
    setDraftIncomeTitles([]);
    setDraftTags([]);
    setTypeFilter('all');
    setSelectedCategories([]);
    setSelectedIncomeTitles([]);
    setSelectedTags([]);
    setFilterSheetOpen(false);
  };

  const handleResetAll = () => {
    setOpenSwipeId(null);
    setSearchQuery('');
    setTypeFilter('all');
    setSelectedCategories([]);
    setSelectedIncomeTitles([]);
    setSelectedTags([]);
  };

  if (transactions.length === 0) {
    return (
      <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl p-8 text-center">
        <div className="w-11 h-11 rounded-xl bg-[#F4F2EC] flex items-center justify-center mx-auto mb-3">
          <ReceiptText className="w-5 h-5 text-[#71717A]/70" />
        </div>
        <p className="text-sm font-semibold text-[#18181B]">Операций пока нет</p>
        <p className="text-xs text-[#71717A] mt-1 leading-relaxed">
          Нажмите на микрофон или кнопку «Ввести» внизу, чтобы записать первую
          операцию.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3.5">
        {/* Панель поиска и кнопка «Фильтры» */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setOpenSwipeId(null);
                setSearchQuery(e.target.value);
              }}
              placeholder="Поиск или #тег..."
              aria-label="Поиск операций или тегов"
              className="w-full pl-9 pr-9 py-2.5 bg-[#FFFFFF] border border-[#E8E5DC] rounded-xl text-sm text-[#18181B] placeholder:text-[#71717A]/60 focus:outline-none focus:border-[#18181B] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Очистить поиск"
                className="p-1 rounded-lg text-[#71717A] hover:bg-[#F7F6F2] hover:text-[#18181B] absolute right-2 top-1/2 -translate-y-1/2 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openFilterSheet}
            className={`shrink-0 h-[42px] px-3.5 rounded-xl border text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeFiltersCount > 0
                ? 'bg-[#18181B] border-[#18181B] text-[#FFFFFF]'
                : 'bg-[#FFFFFF] border-[#E8E5DC] text-[#18181B] hover:bg-[#FAF9F5]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Фильтры</span>
            {activeFiltersCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full text-[10px] tabular-nums font-semibold bg-[#FFFFFF]/20 text-[#FFFFFF]">
                {activeFiltersCount}
              </span>
            )}
          </button>
        </div>

        {/* Живой счётчик выборки */}
        {hasActiveSearchOrFilter && (
          <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0 truncate text-[#71717A]">
              <span>Найдено: </span>
              <span className="tabular-nums font-semibold text-[#18181B]">
                {filteredTransactions.length}
              </span>{' '}
              <span>{pluralizeOperations(filteredTransactions.length)}</span>
              <span className="mx-1.5">·</span>
              <AmountText
                amount={filteredNetTotal}
                sign={filteredNetTotal > 0 ? 'plus' : 'auto'}
                className={`font-semibold ${
                  filteredNetTotal > 0
                    ? 'text-[#2E6F40]'
                    : filteredNetTotal < 0
                      ? 'text-[#C2410C]'
                      : 'text-[#18181B]'
                }`}
              />
            </div>

            <button
              type="button"
              onClick={handleResetAll}
              className="shrink-0 text-[#71717A] hover:text-[#18181B] font-medium transition-colors cursor-pointer"
            >
              Сбросить
            </button>
          </div>
        )}

        {/* Список отфильтрованных операций со свайпом влево */}
        {groupedTransactions.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl p-8 text-center">
            <Search className="w-7 h-7 text-[#71717A]/50 mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#18181B]">
              Ничего не найдено
            </p>
            <p className="text-xs text-[#71717A] mt-1">
              Попробуйте изменить запрос или сбросить выбранные фильтры.
            </p>
            <button
              type="button"
              onClick={handleResetAll}
              className="mt-3 px-3.5 py-1.5 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-xs font-medium text-[#18181B] hover:border-[#18181B] transition-colors cursor-pointer"
            >
              Сбросить фильтры
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedTransactions.map(([dayKey, dayTransactions]) => (
              <div key={dayKey}>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#71717A] px-1 mb-2">
                  {formatDayHeader(dayKey)}
                </h3>

                <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl divide-y divide-[#F2EFE8] overflow-hidden">
                  {dayTransactions.map((tx) => (
                    <SwipeableTransactionRow
                      key={tx.id}
                      tx={tx}
                      txTime={formatTxTime(tx.created_at)}
                      isOpen={openSwipeId === tx.id}
                      onOpen={() => setOpenSwipeId(tx.id)}
                      onClose={() =>
                        setOpenSwipeId((current) =>
                          current === tx.id ? null : current
                        )
                      }
                      onEdit={(target) => {
                        setOpenSwipeId(null);
                        onEditTransaction(target);
                      }}
                      onRepeat={onRepeatTransaction}
                      onDelete={onDeleteTransaction}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Шторка фильтров */}
      <BottomSheet
        isOpen={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Фильтры истории"
        closeLabel="Закрыть фильтры"
      >
        {/* Переключатель типа операции */}
        <div className="mb-4 shrink-0">
          <span className="block text-xs font-medium uppercase tracking-wider text-[#71717A] mb-2">
            Тип операции
          </span>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F7F6F2] rounded-xl border border-[#E6E4DD]">
            {(
              [
                { value: 'all', label: 'Все' },
                { value: 'expense', label: 'Расходы' },
                { value: 'income', label: 'Доходы' },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => handleDraftTypeChange(option.value)}
                className={`py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  draftType === option.value
                    ? 'bg-[#FFFFFF] text-[#18181B] border border-[#E6E4DD]'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/* Скроллируемая область: теги + категории/источники дохода */}
        <div className="min-h-0 flex-1 overflow-y-auto space-y-4 mb-4">
          {availableTags.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
                  Теги
                </span>
                {draftTags.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDraftTags([])}
                    className="text-xs font-medium text-[#71717A] hover:text-[#18181B] transition-colors cursor-pointer"
                  >
                    Очистить ({draftTags.length})
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {availableTags.map((tag) => {
                  const active = draftTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleDraftTag(tag)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#18181B] border-[#18181B] text-[#FFFFFF]'
                          : 'bg-[#F7F6F2] border-[#E6E4DD] text-[#18181B] hover:border-[#C8C5BC]'
                      }`}
                    >
                      #{tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {draftType === 'income' ? (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
                  Источники дохода
                </span>
                {draftIncomeTitles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDraftIncomeTitles([])}
                    className="text-xs font-medium text-[#71717A] hover:text-[#18181B] transition-colors cursor-pointer"
                  >
                    Очистить ({draftIncomeTitles.length})
                  </button>
                )}
              </div>

              {availableIncomeTitles.length === 0 ? (
                <div className="bg-[#F7F6F2] border border-[#E6E4DD] rounded-2xl p-5 text-center text-xs text-[#71717A]">
                  В этом месяце доходов пока нет
                </div>
              ) : (
                <div className="bg-[#F7F6F2] border border-[#E6E4DD] rounded-2xl divide-y divide-[#E6E4DD]">
                  {availableIncomeTitles.map((incomeTitle) => {
                    const checked = draftIncomeTitles.includes(incomeTitle);
                    return (
                      <button
                        key={incomeTitle}
                        type="button"
                        onClick={() => toggleDraftIncomeTitle(incomeTitle)}
                        className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FFFFFF]/70 transition-colors cursor-pointer"
                      >
                        <span
                          className={`text-sm truncate ${
                            checked
                              ? 'font-medium text-[#18181B]'
                              : 'text-[#18181B]/80'
                          }`}
                        >
                          {incomeTitle}
                        </span>
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-[#18181B] border-[#18181B] text-[#FFFFFF]'
                              : 'bg-[#FFFFFF] border-[#C8C5BC]'
                          }`}
                        >
                          {checked && (
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
                  Категории
                </span>
                {draftCategories.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDraftCategories([])}
                    className="text-xs font-medium text-[#71717A] hover:text-[#18181B] transition-colors cursor-pointer"
                  >
                    Очистить ({draftCategories.length})
                  </button>
                )}
              </div>

              <div className="bg-[#F7F6F2] border border-[#E6E4DD] rounded-2xl divide-y divide-[#E6E4DD]">
                {visibleCategories.map((category) => {
                  const checked = draftCategories.includes(category);
                  const meta = getCategoryMeta(category);
                  const CategoryIcon = meta.icon;

                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => toggleDraftCategory(category)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FFFFFF]/70 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg shrink-0 flex items-center justify-center ${meta.bgClass} ${meta.textClass}`}
                        >
                          <CategoryIcon className="w-3.5 h-3.5" />
                        </span>
                        <span
                          className={`text-sm truncate ${
                            checked
                              ? 'font-medium text-[#18181B]'
                              : 'text-[#18181B]/80'
                          }`}
                        >
                          {category}
                        </span>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'bg-[#18181B] border-[#18181B] text-[#FFFFFF]'
                            : 'bg-[#FFFFFF] border-[#C8C5BC]'
                        }`}
                      >
                        {checked && (
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Кнопки действий */}
        <div className="grid grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleResetFiltersInSheet}
            className="py-3 px-4 rounded-xl bg-[#F7F6F2] border border-[#E6E4DD] text-sm font-medium text-[#18181B] hover:border-[#18181B] transition-colors cursor-pointer"
          >
            Сбросить
          </button>
          <button
            type="button"
            onClick={handleApplyFilters}
            className="py-3 px-4 rounded-xl bg-[#18181B] text-[#FFFFFF] text-sm font-medium hover:bg-[#18181B]/90 transition-colors cursor-pointer"
          >
            Применить
          </button>
        </div>
      </BottomSheet>
    </>
  );
}