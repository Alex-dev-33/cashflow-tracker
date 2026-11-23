type HapticStyle = 'light' | 'success' | 'error';

const PATTERNS: Record<HapticStyle, number | number[] | null> = {
  light: 8,
  success: null, // Отключено, чтобы не отвлекать при обычных сохранениях
  error: [14, 28, 14],
};

export function triggerHaptic(style: HapticStyle = 'light'): void {
  const pattern = PATTERNS[style];
  if (
    !pattern ||
    typeof navigator === 'undefined' ||
    typeof navigator.vibrate !== 'function'
  ) {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    // Игнорируем ограничения браузера
  }
}