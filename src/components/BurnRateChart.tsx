'use client';

import { useMemo, useRef, useState } from 'react';
import type { BurnRatePoint } from '@/lib/analytics';
import { formatMonthYearRu, formatRub } from '@/lib/format';

interface BurnRateChartProps {
  monthA: string;
  monthB: string;
  points: BurnRatePoint[];
  maxValue: number;
  defaultSelectedDay: number;
  maxDays: number;
}

const CHART_W = 340;
const CHART_H = 165;
const PAD_LEFT = 8;
const PAD_RIGHT = 8;
const PAD_TOP = 14;
const PAD_BOTTOM = 24;

const PLOT_W = CHART_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = CHART_H - PAD_TOP - PAD_BOTTOM;

function formatCompactRub(value: number): string {
  if (value === 0) return '0';
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace('.0', '')}M`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 100) / 10}к`.replace('.0к', 'к');
  }
  return String(Math.round(value));
}

export function BurnRateChart({
  monthA,
  monthB,
  points,
  maxValue,
  defaultSelectedDay,
  maxDays,
}: BurnRateChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selectedDayOverride, setSelectedDayOverride] = useState<{
    key: string;
    day: number;
  } | null>(null);

  const pairKey = `${monthA}__${monthB}`;
  const selectedDay =
    selectedDayOverride && selectedDayOverride.key === pairKey
      ? Math.min(selectedDayOverride.day, maxDays)
      : defaultSelectedDay;

  const yMax = useMemo(() => {
    if (maxValue <= 0) return 1000;
    return maxValue * 1.1;
  }, [maxValue]);

  const getX = (day: number) => {
    if (maxDays <= 1) return PAD_LEFT;
    return PAD_LEFT + ((day - 1) / (maxDays - 1)) * PLOT_W;
  };

  const getY = (value: number) => {
    const ratio = Math.min(Math.max(value / yMax, 0), 1);
    return PAD_TOP + PLOT_H - ratio * PLOT_H;
  };

  const pathA = useMemo(() => {
    const valid = points.filter((p) => p.cumulativeA !== null);
    if (valid.length === 0) return '';
    return valid
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${getX(p.day).toFixed(1)} ${getY(
            p.cumulativeA as number
          ).toFixed(1)}`
      )
      .join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, yMax, maxDays]);

  const pathB = useMemo(() => {
    const valid = points.filter((p) => p.cumulativeB !== null);
    if (valid.length === 0) return '';
    return valid
      .map(
        (p, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${getX(p.day).toFixed(1)} ${getY(
            p.cumulativeB as number
          ).toFixed(1)}`
      )
      .join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, yMax, maxDays]);

  const activePoint =
    points.find((p) => p.day === selectedDay) ?? points[points.length - 1];

  const handlePointerPick = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;

    const relativeX = ((clientX - rect.left) / rect.width) * CHART_W;
    const clampedPlotX = Math.min(
      Math.max(relativeX - PAD_LEFT, 0),
      PLOT_W
    );
    const ratio = PLOT_W > 0 ? clampedPlotX / PLOT_W : 0;
    const day = Math.round(ratio * (maxDays - 1)) + 1;
    setSelectedDayOverride({ key: pairKey, day });
  };

  const dayDiff =
    activePoint &&
    activePoint.cumulativeA !== null &&
    activePoint.cumulativeB !== null
      ? Math.round((activePoint.cumulativeA - activePoint.cumulativeB) * 100) /
        100
      : null;

  const xTicks = [1, 10, 20, maxDays];

  return (
    <section className="bg-[#FFFFFF] border border-[#E6E4DD] rounded-2xl p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h2 className="text-sm font-semibold text-[#18181B]">
            Темп трат день ко дню
          </h2>
          <p className="text-xs text-[#71717A] mt-0.5">
            Накопленные расходы — нажмите на график по дате
          </p>
        </div>
      </div>

      {/* Легенда */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#71717A] mb-3">
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-4 h-0.5 bg-[#18181B] rounded-full" />
          <span className="font-medium text-[#18181B]">
            {formatMonthYearRu(monthA)}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-4 border-t-2 border-dashed border-[#A1A1AA]" />
          <span>{formatMonthYearRu(monthB)}</span>
        </div>
      </div>

      {maxValue <= 0 ? (
        <div className="py-10 text-center text-xs text-[#71717A] bg-[#F7F6F2] rounded-xl border border-[#E6E4DD]">
          За выбранные месяцы пока нет расходов для построения графика
        </div>
      ) : (
        <>
          {/* Интерактивная карточка выбранного дня */}
          {activePoint && (
            <div className="bg-[#F7F6F2] border border-[#E6E4DD] rounded-xl px-3 py-2.5 mb-3">
              <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                <span className="font-medium text-[#18181B]">
                  К <span className="font-mono">{activePoint.day}-му</span> числу
                </span>
                {dayDiff !== null && (
                  <span
                    className={`font-mono font-semibold ${
                      dayDiff > 0
                        ? 'text-[#C2410C]'
                        : dayDiff < 0
                          ? 'text-[#2E6F40]'
                          : 'text-[#71717A]'
                    }`}
                  >
                    {dayDiff === 0
                      ? '0 ₽'
                      : formatRub(dayDiff, { showPlus: true })}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="min-w-0">
                  <span className="block text-[11px] text-[#71717A] truncate">
                    {formatMonthYearRu(monthA)}
                  </span>
                  <span className="font-mono font-semibold text-[#18181B]">
                    {activePoint.cumulativeA !== null
                      ? formatRub(activePoint.cumulativeA)
                      : '—'}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="block text-[11px] text-[#71717A] truncate">
                    {formatMonthYearRu(monthB)}
                  </span>
                  <span className="font-mono font-semibold text-[#71717A]">
                    {activePoint.cumulativeB !== null
                      ? formatRub(activePoint.cumulativeB)
                      : '—'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* SVG график */}
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="w-full h-auto select-none cursor-crosshair overflow-visible"
            onClick={(e) => handlePointerPick(e.clientX)}
            onPointerDown={(e) => handlePointerPick(e.clientX)}
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse' || e.buttons === 1) {
                handlePointerPick(e.clientX);
              }
            }}
            role="img"
            aria-label="График накопленных расходов день ко дню"
          >
            {/* Горизонтальная сетка */}
            {[0, 0.5, 1].map((fraction) => {
              const y = PAD_TOP + PLOT_H - fraction * PLOT_H;
              const labelValue = fraction * yMax;
              return (
                <g key={fraction}>
                  <line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={CHART_W - PAD_RIGHT}
                    y2={y}
                    stroke="#EAE8E1"
                    strokeWidth="1"
                  />
                  {fraction > 0 && (
                    <text
                      x={PAD_LEFT}
                      y={y - 3}
                      fill="#A1A1AA"
                      fontSize="9"
                      className="font-mono"
                    >
                      {formatCompactRub(labelValue)}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Вертикальная направляющая выбранного дня */}
            {activePoint && (
              <line
                x1={getX(activePoint.day)}
                y1={PAD_TOP}
                x2={getX(activePoint.day)}
                y2={PAD_TOP + PLOT_H}
                stroke="#D6D3CB"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {/* Линия Месяца Б (серая пунктирная) */}
            {pathB && (
              <path
                d={pathB}
                fill="none"
                stroke="#A1A1AA"
                strokeWidth="2"
                strokeDasharray="4 4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Линия Месяца А (сплошная тёмная) */}
            {pathA && (
              <path
                d={pathA}
                fill="none"
                stroke="#18181B"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Точки на выбранном дне */}
            {activePoint && activePoint.cumulativeB !== null && (
              <circle
                cx={getX(activePoint.day)}
                cy={getY(activePoint.cumulativeB)}
                r="3.5"
                fill="#FFFFFF"
                stroke="#71717A"
                strokeWidth="2"
              />
            )}

            {activePoint && activePoint.cumulativeA !== null && (
              <circle
                cx={getX(activePoint.day)}
                cy={getY(activePoint.cumulativeA)}
                r="4.2"
                fill="#18181B"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
            )}

            {/* Подписи оси X */}
            {xTicks.map((day) => (
              <text
                key={day}
                x={getX(day)}
                y={CHART_H - 6}
                textAnchor={
                  day === 1 ? 'start' : day === maxDays ? 'end' : 'middle'
                }
                fill="#71717A"
                fontSize="10"
                className="font-mono"
              >
                {day}
              </text>
            ))}
          </svg>
        </>
      )}
    </section>
  );
}