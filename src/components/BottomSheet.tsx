'use client';

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  closeLabel?: string;
  children: ReactNode;
  contentClassName?: string;
}

const CLOSE_DRAG_THRESHOLD_PX = 90;
const CLOSE_VELOCITY_PX_PER_MS = 0.55;

export function BottomSheet({
  isOpen,
  onClose,
  title,
  closeLabel = 'Закрыть',
  children,
  contentClassName = 'px-5 pb-7',
}: BottomSheetProps) {
  const [mounted, setMounted] = useState(isOpen);
  const [visible, setVisible] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartYRef = useRef<number | null>(null);
  const dragStartTimeRef = useRef<number>(0);

  // Плавное монтирование и размонтирование без синхронного setState в эффекте
  useEffect(() => {
    if (isOpen) {
      const frame = requestAnimationFrame(() => {
        setMounted(true);
      });
      return () => cancelAnimationFrame(frame);
    }

    const frame = requestAnimationFrame(() => {
      setVisible(false);
    });
    const timer = setTimeout(() => {
      setMounted(false);
      setDragOffset(0);
      setIsDragging(false);
    }, 320);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [isOpen]);

  // Запускаем анимацию выезда на следующем кадре после монтирования
  useEffect(() => {
    if (!mounted || !isOpen) return;

    let innerFrame = 0;
    const outerFrame = requestAnimationFrame(() => {
      innerFrame = requestAnimationFrame(() => {
        setVisible(true);
      });
    });

    return () => {
      cancelAnimationFrame(outerFrame);
      cancelAnimationFrame(innerFrame);
    };
  }, [mounted, isOpen]);

  // Блокируем скролл фона и слушаем Escape
  useEffect(() => {
    if (!mounted) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mounted, onClose]);

  const handleHandlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragStartYRef.current = e.clientY;
    dragStartTimeRef.current = performance.now();
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHandlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const delta = e.clientY - dragStartYRef.current;
    setDragOffset(Math.max(0, delta));
  };

  const finishDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;

    const delta = Math.max(0, e.clientY - dragStartYRef.current);
    const elapsed = Math.max(1, performance.now() - dragStartTimeRef.current);
    const velocity = delta / elapsed;

    dragStartYRef.current = null;
    setIsDragging(false);

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (delta >= CLOSE_DRAG_THRESHOLD_PX || velocity >= CLOSE_VELOCITY_PX_PER_MS) {
      onClose();
    } else {
      setDragOffset(0);
    }
  };

  if (!mounted || typeof document === 'undefined') return null;

  const sheetTransform = !visible
    ? 'translateY(100%)'
    : dragOffset > 0
      ? `translateY(${dragOffset}px)`
      : 'translateY(0)';

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center transition-colors duration-300 ${
        visible ? 'bg-black/40 backdrop-blur-[1.5px]' : 'bg-black/0'
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ transform: sheetTransform }}
        className={`w-full max-w-md bg-[#FFFFFF] border-t border-x border-[#E6E4DD] rounded-t-3xl max-h-[88vh] flex flex-col shadow-2xl will-change-transform ${
          isDragging
            ? 'transition-none'
            : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Зона захвата (drag handle) — свайп вниз работает строго здесь */}
        <div
          onPointerDown={handleHandlePointerDown}
          onPointerMove={handleHandlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          className="pt-3 pb-2 flex justify-center touch-none select-none cursor-grab active:cursor-grabbing shrink-0"
        >
          <span className="w-10 h-1.5 rounded-full bg-[#D8D4C9]" />
        </div>

        {/* Опциональный заголовок */}
        {title && (
          <div className="px-5 pb-3.5 flex items-center justify-between gap-2 shrink-0">
            <h2 className="text-base font-semibold text-[#18181B]">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="p-1.5 rounded-full text-[#71717A] hover:bg-[#F7F6F2] hover:text-[#18181B] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Тело шторки */}
        <div className={`min-h-0 flex-1 flex flex-col ${contentClassName}`}>
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}