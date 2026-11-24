'use client';

import { useEffect, useState } from 'react';
import { Mic, Square, Keyboard, Loader2, X } from 'lucide-react';
import type { Transaction } from '@/types/database';
import {
  IDLE_AUDIO_LEVELS,
  MAX_RECORDING_SECONDS,
} from '@/hooks/useVoiceRecorder';

export interface ToastState {
  id: number;
  message: string;
  editableTx?: Transaction | null;
  undoAvailable?: boolean;
  isError?: boolean;
}

interface BottomDockProps {
  isRecording: boolean;
  recordingSeconds: number;
  audioLevels?: number[];
  isParsingVoice: boolean;
  toast: ToastState | null;
  onToggleRecording: () => void;
  onCancelRecording: () => void;
  onOpenManualInput: () => void;
  onFixFromToast: () => void;
  onUndoFromToast?: () => void;
}

type PillMode = 'recording' | 'parsing' | null;

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function BottomDock({
  isRecording,
  recordingSeconds,
  audioLevels = IDLE_AUDIO_LEVELS,
  isParsingVoice,
  toast,
  onToggleRecording,
  onCancelRecording,
  onOpenManualInput,
  onFixFromToast,
  onUndoFromToast,
}: BottomDockProps) {
  const levels = audioLevels.length > 0 ? audioLevels : IDLE_AUDIO_LEVELS;

  const activePillMode: PillMode = isRecording
    ? 'recording'
    : isParsingVoice
      ? 'parsing'
      : null;

  const [displayedPillMode, setDisplayedPillMode] =
    useState<PillMode>(activePillMode);
  const [pillVisible, setPillVisible] = useState(false);

  const shouldShowToast = Boolean(toast) && !isRecording && !isParsingVoice;
  const [displayedToast, setDisplayedToast] = useState<ToastState | null>(
    shouldShowToast ? toast : null
  );
  const [toastVisible, setToastVisible] = useState(false);

  // Плавное появление и сворачивание плашки записи / распознавания голоса
  useEffect(() => {
    if (activePillMode) {
      let innerFrame = 0;
      const outerFrame = requestAnimationFrame(() => {
        setDisplayedPillMode(activePillMode);
        innerFrame = requestAnimationFrame(() => {
          setPillVisible(true);
        });
      });
      return () => {
        cancelAnimationFrame(outerFrame);
        cancelAnimationFrame(innerFrame);
      };
    }

    const frame = requestAnimationFrame(() => {
      setPillVisible(false);
    });
    const timer = setTimeout(() => {
      setDisplayedPillMode(null);
    }, 240);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [activePillMode]);

  // Плавное появление и сворачивание Toast
  useEffect(() => {
    if (shouldShowToast && toast) {
      let innerFrame = 0;
      const outerFrame = requestAnimationFrame(() => {
        setDisplayedToast(toast);
        innerFrame = requestAnimationFrame(() => {
          setToastVisible(true);
        });
      });
      return () => {
        cancelAnimationFrame(outerFrame);
        cancelAnimationFrame(innerFrame);
      };
    }

    const frame = requestAnimationFrame(() => {
      setToastVisible(false);
    });
    const timer = setTimeout(() => {
      setDisplayedToast(null);
    }, 240);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [shouldShowToast, toast]);

  return (
    <>
      {/* Статус записи с живой аудиоволной / распознавание голоса */}
      {displayedPillMode && (
        <div
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-40 transition-all duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            pillVisible
              ? 'opacity-100 translate-y-0 scale-100'
              : 'opacity-0 translate-y-2 scale-95 pointer-events-none'
          }`}
        >
          <div className="bg-[#FFFFFF]/95 backdrop-blur-md border border-[#EAE7DF] text-[#18181B] text-xs font-medium px-4 py-2.5 rounded-full shadow-lg shadow-black/8 flex items-center gap-2.5">
            {displayedPillMode === 'recording' ? (
              <>
                <div
                  className="flex items-center gap-[3px] h-4"
                  aria-hidden="true"
                >
                  {levels.map((level, idx) => {
                    const heightPx = Math.round(
                      Math.max(0.18, Math.min(1, level)) * 16
                    );
                    return (
                      <span
                        key={idx}
                        style={{ height: `${heightPx}px` }}
                        className="w-[3px] rounded-full bg-[#DC2626] transition-[height] duration-75 ease-out"
                      />
                    );
                  })}
                </div>

                <div className="flex items-baseline gap-1 tabular-nums">
                  <span className="font-semibold text-[#DC2626]">
                    {formatTimer(recordingSeconds)}
                  </span>
                  <span className="text-[#71717A]">
                    / {formatTimer(MAX_RECORDING_SECONDS)}
                  </span>
                </div>
              </>
            ) : (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2E6F40]" />
                <span>Распознаём речь...</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Всплывающая плашка (Toast) на 4 секунды с плавным выездом и сворачиванием */}
      {displayedToast && (
        <div
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-sm transition-all duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            toastVisible
              ? 'opacity-100 translate-y-0 scale-100'
              : 'opacity-0 translate-y-2 scale-95 pointer-events-none'
          }`}
        >
          <div
            className={`px-4 py-3 rounded-2xl shadow-lg flex items-center justify-between gap-3 text-xs font-medium ${
              displayedToast.isError
                ? 'bg-[#C2410C] text-[#FFFFFF]'
                : 'bg-[#18181B] text-[#FFFFFF]'
            }`}
          >
            <span className="truncate">{displayedToast.message}</span>

            {displayedToast.undoAvailable && onUndoFromToast ? (
              <button
                type="button"
                onClick={onUndoFromToast}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-[#FFFFFF]/18 hover:bg-[#FFFFFF]/28 text-[#FAF9F6] font-semibold transition-colors cursor-pointer"
              >
                Отменить
              </button>
            ) : displayedToast.editableTx ? (
              <button
                type="button"
                onClick={onFixFromToast}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-[#FFFFFF]/15 hover:bg-[#FFFFFF]/25 text-[#FFFFFF] font-semibold transition-colors cursor-pointer"
              >
                Поправить
              </button>
            ) : null}
          </div>
        </div>
      )}

      {/* Нижний док: Микрофон + Клавиатура */}
      <div className="fixed bottom-0 inset-x-0 z-30 pointer-events-none">
        <div className="max-w-md mx-auto px-4 pb-5 pt-3 bg-gradient-to-t from-[#F7F6F2] via-[#F7F6F2]/95 to-transparent flex items-center justify-center gap-3">
          {isRecording && (
            <button
              type="button"
              onClick={onCancelRecording}
              aria-label="Отменить запись"
              className="pointer-events-auto h-12 px-4 rounded-full bg-[#FFFFFF] border border-[#EAE7DF] text-[#71717A] hover:text-[#18181B] shadow-md active:scale-95 transition-all flex items-center gap-1.5 text-xs font-medium cursor-pointer"
            >
              <X className="w-4 h-4" />
              Отмена
            </button>
          )}

          <button
            type="button"
            disabled={isParsingVoice}
            onClick={onToggleRecording}
            aria-label={isRecording ? 'Остановить запись' : 'Голосовой ввод'}
            className={`pointer-events-auto w-14 h-14 rounded-full text-[#FFFFFF] shadow-lg active:scale-95 transition-all flex items-center justify-center cursor-pointer disabled:opacity-60 ${
              isRecording
                ? 'bg-[#DC2626] ring-4 ring-[#DC2626]/20'
                : 'bg-[#18181B] hover:bg-[#18181B]/90'
            }`}
          >
            {isParsingVoice ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : isRecording ? (
              <Square className="w-5 h-5 fill-current" />
            ) : (
              <Mic className="w-6 h-6" />
            )}
          </button>

          {!isRecording && (
            <button
              type="button"
              disabled={isParsingVoice}
              onClick={onOpenManualInput}
              aria-label="Текстовый или ручной ввод операции"
              className="pointer-events-auto h-14 px-5 rounded-full bg-[#FFFFFF] border border-[#EAE7DF] text-[#18181B] shadow-md hover:bg-[#F7F6F2] active:scale-95 transition-all flex items-center gap-2 text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              <Keyboard className="w-5 h-5 text-[#71717A]" />
              <span>Ввести</span>
            </button>
          )}
        </div>
      </div>
    </>
  );
}