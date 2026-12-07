/**
 * Where Tab should move focus inside a dialog, or null to let the browser do it.
 * `current` is the focused item's index among the dialog's focusable items,
 * or -1 when focus is outside them (for example on the dialog itself).
 */
export function trapTarget(
  count: number,
  current: number,
  shift: boolean,
): number | null {
  if (count === 0) return null;
  if (current < 0) return shift ? count - 1 : 0;
  if (!shift && current === count - 1) return 0;
  if (shift && current === 0) return count - 1;
  return null;
}
