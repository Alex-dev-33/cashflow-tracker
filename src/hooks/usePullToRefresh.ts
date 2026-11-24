'use client';

import { useEffect, useRef, useState } from 'react';

interface UsePullToRefreshOptions {
  disabled?: boolean;
  thresholdPx?: number;
  maxPullPx?: number;
  onRefresh: () => Promise<void>;
}

const DEFAULT_THRESHOLD_PX = 64;
const DEFAULT_MAX_PULL_PX = 96;

export function usePullToRefresh({
  disabled = false,
  thresholdPx = DEFAULT_THRESHOLD_PX,
  maxPullPx = DEFAULT_MAX_PULL_PX,
  onRefresh,
}: UsePullToRefreshOptions) {
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const isPullingRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const refreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (disabled) {
      startXRef.current = null;
      startYRef.current = null;
      isPullingRef.current = false;
      pullDistanceRef.current = 0;
      const frame = requestAnimationFrame(() => {
        setPullDistance(0);
      });
      return () => cancelAnimationFrame(frame);
    }

    const handleTouchStart = (e: TouchEvent) => {
      if (refreshingRef.current || e.touches.length !== 1) return;
      if (window.scrollY > 2) return;

      const touch = e.touches[0];
      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      isPullingRef.current = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (
        refreshingRef.current ||
        startYRef.current === null ||
        startXRef.current === null ||
        e.touches.length !== 1
      ) {
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - startXRef.current;
      const dy = touch.clientY - startYRef.current;

      if (!isPullingRef.current) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;

        // Если тянут вверх, вбок или страница уже прокручена — отпускаем жест
        if (dy <= 0 || Math.abs(dx) > dy * 0.85 || window.scrollY > 2) {
          startXRef.current = null;
          startYRef.current = null;
          return;
        }
        isPullingRef.current = true;
      }

      if (dy <= 0) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      // Мягкое резиновое сопротивление
      const damped = Math.min(maxPullPx, Math.round(dy * 0.45));
      pullDistanceRef.current = damped;
      setPullDistance(damped);
    };

    const finishPull = () => {
      const pulled = pullDistanceRef.current;
      const wasPulling = isPullingRef.current;

      startXRef.current = null;
      startYRef.current = null;
      isPullingRef.current = false;

      if (!wasPulling) return;

      if (pulled >= thresholdPx && !refreshingRef.current) {
        refreshingRef.current = true;
        setIsRefreshing(true);
        pullDistanceRef.current = thresholdPx * 0.75;
        setPullDistance(Math.round(thresholdPx * 0.75));

        void onRefreshRef.current().finally(() => {
          refreshingRef.current = false;
          setIsRefreshing(false);
          pullDistanceRef.current = 0;
          setPullDistance(0);
        });
      } else {
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', finishPull, { passive: true });
    window.addEventListener('touchcancel', finishPull, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', finishPull);
      window.removeEventListener('touchcancel', finishPull);
    };
  }, [disabled, thresholdPx, maxPullPx]);

  const progress = Math.min(1, pullDistance / thresholdPx);
  const isReadyToRefresh = pullDistance >= thresholdPx;

  return {
    pullDistance,
    progress,
    isReadyToRefresh,
    isRefreshing,
  };
}