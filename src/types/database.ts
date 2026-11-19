export type TransactionType = 'income' | 'expense';

export type InputMethod = 'voice' | 'text' | 'obligation';

export const CATEGORIES = [
  'Продукты',
  'Кафе и рестораны',
  'Транспорт',
  'Жилье и связь',
  'Долги',
  'Здоровье и уход',
  'Спорт',
  'Подписки и сервисы',
  'Покупки и развлечения',
  'Доходы',
] as const;

export type Category = (typeof CATEGORIES)[number];

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  category: Category;
  title: string;
  raw_input: string | null;
  input_method: InputMethod;
  obligation_id: string | null;
  created_at: string;
}

export interface Obligation {
  id: string;
  title: string;
  amount: number;
  category: Category;
  due_day: number;
  month_year: string;
  is_paid: boolean;
  paid_at: string | null;
}