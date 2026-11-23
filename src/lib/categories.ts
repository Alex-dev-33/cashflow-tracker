import {
  ShoppingBasket,
  UtensilsCrossed,
  Car,
  Home,
  CreditCard,
  HeartPulse,
  Dumbbell,
  Repeat,
  ShoppingBag,
  TrendingUp,
  Tag,
  type LucideIcon,
} from 'lucide-react';
import type { Category } from '@/types/database';

export interface CategoryMeta {
  icon: LucideIcon;
  bgClass: string;
  textClass: string;
  dotColor: string;
}

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  Продукты: {
    icon: ShoppingBasket,
    bgClass: 'bg-[#E7F0E9]',
    textClass: 'text-[#2E6F40]',
    dotColor: '#2E6F40',
  },
  'Кафе и рестораны': {
    icon: UtensilsCrossed,
    bgClass: 'bg-[#F5EBE0]',
    textClass: 'text-[#A65A1E]',
    dotColor: '#A65A1E',
  },
  Транспорт: {
    icon: Car,
    bgClass: 'bg-[#E6EEF4]',
    textClass: 'text-[#2E5D82]',
    dotColor: '#2E5D82',
  },
  'Жилье и связь': {
    icon: Home,
    bgClass: 'bg-[#EEECE6]',
    textClass: 'text-[#57534E]',
    dotColor: '#57534E',
  },
  Долги: {
    icon: CreditCard,
    bgClass: 'bg-[#F6E6E4]',
    textClass: 'text-[#B5372A]',
    dotColor: '#B5372A',
  },
  'Здоровье и уход': {
    icon: HeartPulse,
    bgClass: 'bg-[#F3E8EE]',
    textClass: 'text-[#9A3E68]',
    dotColor: '#9A3E68',
  },
  Спорт: {
    icon: Dumbbell,
    bgClass: 'bg-[#E4F0EE]',
    textClass: 'text-[#1F6E65]',
    dotColor: '#1F6E65',
  },
  'Подписки и сервисы': {
    icon: Repeat,
    bgClass: 'bg-[#ECEAF5]',
    textClass: 'text-[#5B4B8A]',
    dotColor: '#5B4B8A',
  },
  'Покупки и развлечения': {
    icon: ShoppingBag,
    bgClass: 'bg-[#F7EBE3]',
    textClass: 'text-[#C2410C]',
    dotColor: '#C2410C',
  },
  Доходы: {
    icon: TrendingUp,
    bgClass: 'bg-[#E3F1E7]',
    textClass: 'text-[#2E6F40]',
    dotColor: '#2E6F40',
  },
};

const FALLBACK_META: CategoryMeta = {
  icon: Tag,
  bgClass: 'bg-[#EEECE6]',
  textClass: 'text-[#71717A]',
  dotColor: '#71717A',
};

export function getCategoryMeta(category: string): CategoryMeta {
  return CATEGORY_META[category as Category] ?? FALLBACK_META;
}