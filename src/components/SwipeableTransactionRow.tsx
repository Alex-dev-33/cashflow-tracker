'use client';

import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { CalendarCheck2, Mic, Repeat, Trash2 } from 'lucide-react';
import type { Transaction } from '@/types/database';
import { getCategoryMeta } from '@/lib/categories';
import { AmountText } from '@/components/AmountText';

interface SwipeableTransactionRowProps {
  tx: Transaction;
  txTime: string;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onEdit: (tx: Transaction) => void;
  onRepeat: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
}

const ACTIONS_WIDTH = 148;
const OPEN_THRESHOLD = ACTIONS_WIDTH * 0.42;
const DIRECTION_LOCK_PX = 8;

export function SwipeableTransactionRow({
  tx,
  txTime,
  isOpen,
  onOpen,
  onClose,
  onEdit,
  onRepeat,
  onDelete,
}: SwipeableTransactionRowProps) {
  const [dragOffset, setDragOffset] = useState<number | null>(null);

  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const baseOffsetRef = useRef<number>(0);
  const directionRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const didDragRef = useRef<boolean>(false);
  const currentOffsetRef = useRef<number>(0);

  const isDragging = dragOffset !== null;
  const effectiveOffset = isDragging ? dragOffset : isOpen ? -ACTIONS_WIDTH : 0;
  const actionsVisible = isOpen || effectiveOffset < -1;
  const actionsInteractive = isOpen || effectiveOffset < -20;

  const isIncome = tx.type === 'income';
  const meta = getCategoryMeta(tx.category);
  const CategoryIcon = meta.icon;
  const txTags = tx.tags ?? [];

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    baseOffsetRef.current = isOpen ? -ACTIONS_WIDTH : 0;
    directionRef.current = 'none';
    didDragRef.current = false;
    currentOffsetRef.current = baseOffsetRef.current;
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (startXRef.current === null || startYRef.current === null) return;
    if (directionRef.current === 'vertical') return;

    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (directionRef.current === 'none') {
      if (Math.abs(dx) < DIRECTION_LOCK_PX && Math.abs(dy) < DIRECTION_LOCK_PX) {
        return;
      }

      // Если движение вертикальное — полностью отдаём управление нативному скроллу
      if (Math.abs(dy) > Math.abs(dx) * 1.1) {
        directionRef.current = 'vertical';
        startXRef.current = null;
        startYRef.current = null;
        return;
      }

      directionRef.current = 'horizontal';
      didDragRef.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Игнорируем, если браузер не разрешил capture
      }
    }

    const rawNext = baseOffsetRef.current + dx;
    let clamped: number;

    if (rawNext > 0) {
      clamped = 0;
    } else if (rawNext < -ACTIONS_WIDTH) {
      const overshoot = rawNext + ACTIONS_WIDTH;
      clamped = -ACTIONS_WIDTH + Math.max(-22, overshoot * 0.28);
    } else {
      clamped = rawNext;
    }

    currentOffsetRef.current = clamped;
    setDragOffset(clamped);
  };

  const finishSwipe = (e: ReactPointerEvent<HTMLDivElement>) => {
    const wasHorizontal = directionRef.current === 'horizontal';
    const finalOffset = currentOffsetRef.current;

    startXRef.current = null;
    startYRef.current = null;
    directionRef.current = 'none';

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Игнорируем
      }
    }

    if (!wasHorizontal) return;

    setDragOffset(null);
    if (finalOffset <= -OPEN_THRESHOLD) {
      onOpen();
    } else {
      onClose();
    }
  };

  const handleRowClick = () => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    if (isOpen) {
      onClose();
      return;
    }
    onEdit(tx);
  };

  const handleRepeatClick = () => {
    onClose();
    onRepeat(tx);
  };

  const handleDeleteClick = () => {
    onClose();
    onDelete(tx);
  };

  return (
    <div className="relative overflow-hidden bg-[#FFFFFF]">
      {/* Панель быстрых действий справа (скрыта в покое, чтобы не просвечивать по краю) */}
      <div
        aria-hidden={!actionsInteractive}
        style={{ width: `${ACTIONS_WIDTH}px` }}
        className={`absolute inset-y-0 right-0 flex items-stretch ${
          actionsVisible ? 'opacity-100 visible' : 'opacity-0 invisible'
        } ${actionsInteractive ? 'pointer-events-auto' : 'pointer-events-none'}`}
      >
        <button
          type="button"
          tabIndex={actionsInteractive ? 0 : -1}
          onClick={handleRepeatClick}
          className="flex-1 bg-[#27272A] text-[#FAF9F6] hover:bg-[#18181B] active:opacity-90 transition-colors flex flex-col items-center justify-center gap-1 px-1 cursor-pointer"
        >
          <Repeat className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">Повторить</span>
        </button>

        <button
          type="button"
          tabIndex={actionsInteractive ? 0 : -1}
          onClick={handleDeleteClick}
          className="flex-1 bg-[#DC2626] text-[#FFFFFF] hover:bg-[#B91C1C] active:opacity-90 transition-colors flex flex-col items-center justify-center gap-1 px-1 cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">Удалить</span>
        </button>
      </div>

      {/* Передняя карточка операции */}
      <div
        role="button"
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
        onClick={handleRowClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleRowClick();
          }
        }}
        style={{ transform: `translate3d(${effectiveOffset}px, 0, 0)` }}
        className={`relative z-10 w-full px-3.5 py-3 bg-[#FFFFFF] flex items-center justify-between gap-3 text-left touch-pan-y select-none hover:bg-[#FAF9F5] active:bg-[#F4F2EC] cursor-pointer will-change-transform ${
          isDragging
            ? 'transition-none'
            : 'transition-transform duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center ${meta.bgClass} ${meta.textClass}`}
          >
            <CategoryIcon className="w-[17px] h-[17px]" />
          </span>

          <div className="min-w-0">
            <div className="text-[14px] font-medium text-[#18181B] truncate leading-snug">
              {tx.title}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-xs text-[#71717A]">
              <span className="truncate">{tx.category}</span>
              {txTime && (
                <>
                  <span className="text-[#C8C5BC]">·</span>
                  <span className="tabular-nums shrink-0 text-[#71717A]/80">
                    {txTime}
                  </span>
                </>
              )}
              {tx.input_method === 'voice' && (
                <Mic
                  aria-label="Голосовой ввод"
                  className="w-3 h-3 shrink-0 text-[#71717A]/70"
                />
              )}
              {tx.input_method === 'obligation' && (
                <CalendarCheck2
                  aria-label="Оплата обязательства"
                  className="w-3 h-3 shrink-0 text-[#2E6F40]/75"
                />
              )}
            </div>

            {txTags.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {txTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#F4F2EC] text-[10px] font-medium text-[#57534E] leading-none"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <AmountText
          amount={Number(tx.amount)}
          sign={isIncome ? 'plus' : 'minus'}
          className={`text-[14px] font-semibold whitespace-nowrap shrink-0 ${
            isIncome ? 'text-[#2E6F40]' : 'text-[#18181B]'
          }`}
        />
      </div>
    </div>
  );
}