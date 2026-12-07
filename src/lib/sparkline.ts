const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * SVG `points` for a line through `values`, scaled to the box. Null with
 * fewer than two values. A flat series draws a flat line mid-height.
 */
export function sparklinePoints(
  values: readonly number[],
  width: number,
  height: number,
  pad = 3,
): string | null {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const innerWidth = width - 2 * pad;
  const innerHeight = height - 2 * pad;
  return values
    .map((value, index) => {
      const x = pad + (index / (values.length - 1)) * innerWidth;
      const y = span === 0 ? height / 2 : pad + (1 - (value - min) / span) * innerHeight;
      return `${round1(x)},${round1(y)}`;
    })
    .join(" ");
}
