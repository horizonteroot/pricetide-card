// Automatic layout choice from the card's own size.

import type { LayoutName } from './types';

/** Layout for a card of `w` x `h` px. `grid` means the height is fixed by the dashboard. */
export function layoutFor(w: number, h: number, grid: boolean): LayoutName {
  if (!grid) return w < 300 ? 'small' : 'full';
  if (h < 72) return 'chip';
  if (w < 300) return 'small';
  if (h < 184) return 'medium';
  if (h < 344) return 'medium_plus';
  return w >= 480 || h >= 620 ? 'full' : 'large';
}

/**
 * Same as layoutFor but sticky: the current layout is kept until the size is
 * at least 16 px past a threshold, so a card near a boundary does not flicker.
 */
export function pickLayout(w: number, h: number, grid: boolean, current?: LayoutName): LayoutName {
  const next = layoutFor(w, h, grid);
  if (!current || next === current) return next;
  for (const d of [-16, 16])
    if (
      layoutFor(w + d, h + d, grid) === current ||
      layoutFor(w + d, h, grid) === current ||
      layoutFor(w, h + d, grid) === current
    )
      return current;
  return next;
}
