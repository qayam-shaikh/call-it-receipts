/**
 * One boolean per ball in the call's window (true = already bowled), for the
 * progress dots (DESIGN 11.3). Null when the window length is unknown or too
 * long to draw as dots; the count text still shows then.
 */
export function progressDots(
  used: number,
  total: number,
  max = 12,
): boolean[] | null {
  if (!Number.isInteger(total) || total < 1 || total > max) return null;
  const filled = Math.max(0, Math.min(total, Math.floor(used)));
  return Array.from({ length: total }, (_, index) => index < filled);
}
