'use client';

import {
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { BurnRatePoint } from '@/lib/analytics';
import { formatMonthYearRu } from '@/lib/format';
import { AmountText } from '@/components/AmountText';

interface BurnRateChartProps {
  monthA: string;
  monthB: string;
  points: BurnRatePoint[];
  maxValue: number;
  defaultSelectedDay: number;
  maxDays: number;
}

interface CoordPoint {
  x: number;
  y: number;
}

const CHART_W = 340;
const CHART_H = 172;
const PAD_LEFT = 8;
const PAD_RIGHT = 8;
const PAD_TOP = 16;
const PAD_BOTTOM = 24;

const PLOT_W = CHART_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = CHART_H - PAD_TOP - PAD_BOTTOM;
const PLOT_BOTTOM = PAD_TOP + PLOT_H;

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

function computeX(day: number, maxDays: number): number {
  if (maxDays <= 1) return PAD_LEFT;
  return PAD_LEFT + ((day - 1) / (maxDays - 1)) * PLOT_W;
}

function computeY(value: number, yMax: number): number {
  const ratio = Math.min(Math.max(value / yMax, 0), 1);
  return PLOT_BOTTOM - ratio * PLOT_H;
}

/**
 * Монотонная кубическая интерполяция (Fritsch–Carlson):
 * сглаживает кривую Безье без искусственных «провалов» на ступенчатых расходах.
 */
function buildSmoothMonotonePath(pts: CoordPoint[]): string {
  const n = pts.length;
  if (n < 2) return '';
  if (n === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  const dx: number[] = new Array(n - 1);
  const slopes: number[] = new Array(n - 1);

  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    slopes[i] = dx[i] !== 0 ? (pts[i + 1].y - pts[i].y) / dx[i] : 0;
  }

  const tangents: number[] = new Array(n);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    const prev = slopes[i - 1];
    const next = slopes[i];
    if (prev * next <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (2 * prev * next) / (prev + next);
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const m = slopes[i];
    if (m === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const alpha = tangents[i] / m;
    const beta = tangents[i + 1] / m;
    const mag = alpha * alpha + beta * beta;
    if (mag > 9) {
      const tau = 3 / Math.sqrt(mag);
      tangents[i] = tau * alpha * m;
      tangents[i + 1] = tau * beta * m;
    }
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i];
    const cp1x = pts[i].x + h / 3;
    const cp1y = pts[i].y + (tangents[i] * h) / 3;
    const cp2x = pts[i + 1].x - h / 3;
    const cp2y = pts[i + 1].y - (tangents[i + 1] * h) / 3;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
  }

  return d;
}

export function BurnRateChart({
  monthA,
  monthB,
  points,
  maxValue,
  defaultSelectedDay,
  maxDays,
}: BurnRateChartProps) {
  const gradientId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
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
    return maxValue * 1.12;
  }, [maxValue]);

  const { pathA, areaA, pathB } = useMemo(() => {
    const coordsA: CoordPoint[] = points
      .filter((p) => p.cumulativeA !== null)
      .map((p) => ({
        x: computeX(p.day, maxDays),
        y: computeY(p.cumulativeA as number, yMax),
      }));

    const coordsB: CoordPoint[] = points
      .filter((p) => p.cumulativeB !== null)
      .map((p) => ({
        x: computeX(p.day, maxDays),
        y: computeY(p.cumulativeB as number, yMax),
      }));

    const smoothA = buildSmoothMonotonePath(coordsA);
    const smoothB = buildSmoothMonotonePath(coordsB);

    const closedAreaA =
      smoothA && coordsA.length >= 2
        ? `${smoothA} L ${coordsA[coordsA.length - 1].x.toFixed(1)} ${PLOT_BOTTOM.toFixed(1)} L ${coordsA[0].x.toFixed(1)} ${PLOT_BOTTOM.toFixed(1)} Z`
        : '';

    return {
      pathA: smoothA,
      areaA: closedAreaA,
      pathB: smoothB,
    };
  }, [points, yMax, maxDays]);

  const activePoint =
    points.find((p) => p.day === selectedDay) ?? points[points.length - 1];

  const pickDayFromClientX = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;

    const relativeX = ((clientX - rect.left) / rect.width) * CHART_W;
    const clampedPlotX = Math.min(Math.max(relativeX - PAD_LEFT, 0), PLOT_W);
    const ratio = PLOT_W > 0 ? clampedPlotX / PLOT_W : 0;
    const day = Math.round(ratio * (maxDays - 1)) + 1;
    setSelectedDayOverride({ key: pairKey, day });
  };

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    setIsScrubbing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    pickDayFromClientX(e.clientX);
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (isScrubbing || e.pointerType === 'mouse') {
      pickDayFromClientX(e.clientX);
    }
  };

  const handlePointerEnd = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsScrubbing(false);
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
    <section className="bg-[#FFFFFF] border border-[#EAE7DF] rounded-3xl p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h2 className="text-sm font-semibold text-[#18181B]">
            Темп трат день ко дню
          </h2>
          <p className="text-xs text-[#71717A] mt-0.5">
            Ведите пальцем по графику для сравнения по дням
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
        <div className="py-10 text-center text-xs text-[#71717A] bg-[#F7F6F2] rounded-2xl border border-[#EAE7DF]">
          За выбранные месяцы пока нет расходов для построения графика
        </div>
      ) : (
        <>
          {/* Интерактивная карточка выбранного дня */}
          {activePoint && (
            <div
              className={`rounded-2xl px-3.5 py-2.5 mb-3 border transition-colors ${
                isScrubbing
                  ? 'bg-[#F2EFE8] border-[#D8D4C9]'
                  : 'bg-[#F7F6F2] border-[#EAE7DF]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                <span className="font-medium text-[#18181B]">
                  К{' '}
                  <span className="tabular-nums font-semibold">
                    {activePoint.day}-му
                  </span>{' '}
                  числу
                </span>
                {dayDiff !== null && (
                  <AmountText
                    amount={dayDiff}
                    sign={dayDiff > 0 ? 'plus' : dayDiff < 0 ? 'auto' : 'none'}
                    className={`font-semibold ${
                      dayDiff > 0
                        ? 'text-[#C2410C]'
                        : dayDiff < 0
                          ? 'text-[#2E6F40]'
                          : 'text-[#71717A]'
                    }`}
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="min-w-0">
                  <span className="block text-[11px] text-[#71717A] truncate">
                    {formatMonthYearRu(monthA)}
                  </span>
                  {activePoint.cumulativeA !== null ? (
                    <AmountText
                      amount={activePoint.cumulativeA}
                      sign="none"
                      className="text-[13px] font-semibold text-[#18181B]"
                    />
                  ) : (
                    <span className="text-[13px] font-semibold text-[#71717A]">
                      —
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <span className="block text-[11px] text-[#71717A] truncate">
                    {formatMonthYearRu(monthB)}
                  </span>
                  {activePoint.cumulativeB !== null ? (
                    <AmountText
                      amount={activePoint.cumulativeB}
                      sign="none"
                      className="text-[13px] font-semibold text-[#71717A]"
                    />
                  ) : (
                    <span className="text-[13px] font-semibold text-[#71717A]">
                      —
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SVG график с touch-скруббингом */}
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="w-full h-auto select-none touch-none cursor-crosshair overflow-visible"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            role="img"
            aria-label="График накопленных расходов день ко дню"
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#18181B" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#18181B" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Горизонтальная сетка */}
            {[0, 0.5, 1].map((fraction) => {
              const y = PLOT_BOTTOM - fraction * PLOT_H;
              const labelValue = fraction * yMax;
              return (
                <g key={fraction}>
                  <line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={CHART_W - PAD_RIGHT}
                    y2={y}
                    stroke="#EFECE4"
                    strokeWidth="1"
                  />
                  {fraction > 0 && (
                    <text
                      x={PAD_LEFT}
                      y={y - 4}
                      fill="#A1A1AA"
                      fontSize="9.5"
                      className="tabular-nums"
                    >
                      {formatCompactRub(labelValue)}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Мягкая градиентная заливка под кривой Месяца А */}
            {areaA && <path d={areaA} fill={`url(#${gradientId})`} />}

            {/* Вертикальная направляющая выбранного дня */}
            {activePoint && (
              <line
                x1={computeX(activePoint.day, maxDays)}
                y1={PAD_TOP}
                x2={computeX(activePoint.day, maxDays)}
                y2={PLOT_BOTTOM}
                stroke={isScrubbing ? '#71717A' : '#D6D3CB'}
                strokeWidth={isScrubbing ? '1.3' : '1'}
                strokeDasharray="3 3"
              />
            )}

            {/* Кривая Месяца Б (пунктирная) */}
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

            {/* Кривая Месяца А (сглаженная сплошная) */}
            {pathA && (
              <path
                d={pathA}
                fill="none"
                stroke="#18181B"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Точки на выбранном дне */}
            {activePoint && activePoint.cumulativeB !== null && (
              <circle
                cx={computeX(activePoint.day, maxDays)}
                cy={computeY(activePoint.cumulativeB, yMax)}
                r={isScrubbing ? '4.2' : '3.5'}
                fill="#FFFFFF"
                stroke="#71717A"
                strokeWidth="2"
              />
            )}

            {activePoint && activePoint.cumulativeA !== null && (
              <g>
                {isScrubbing && (
                  <circle
                    cx={computeX(activePoint.day, maxDays)}
                    cy={computeY(activePoint.cumulativeA, yMax)}
                    r="8.5"
                    fill="#18181B"
                    fillOpacity="0.12"
                  />
                )}
                <circle
                  cx={computeX(activePoint.day, maxDays)}
                  cy={computeY(activePoint.cumulativeA, yMax)}
                  r={isScrubbing ? '5' : '4.2'}
                  fill="#18181B"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              </g>
            )}

            {/* Подписи оси X */}
            {xTicks.map((day) => (
              <text
                key={day}
                x={computeX(day, maxDays)}
                y={CHART_H - 6}
                textAnchor={
                  day === 1 ? 'start' : day === maxDays ? 'end' : 'middle'
                }
                fill="#71717A"
                fontSize="10"
                className="tabular-nums"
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