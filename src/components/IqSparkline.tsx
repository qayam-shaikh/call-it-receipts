import { sparklinePoints } from "../lib/sparkline";

/** Call IQ over time (the last 40 points). `values[0]` is the starting IQ. */
export default function IqSparkline({ values }: { values: readonly number[] }) {
  const recent = values.slice(-40);
  const points = sparklinePoints(recent, 280, 44);
  if (!points) {
    return (
      <p className="mt-3 text-xs text-muted">Your IQ line starts after your first call.</p>
    );
  }
  return (
    <svg
      viewBox="0 0 280 44"
      preserveAspectRatio="none"
      className="mt-3 h-11 w-full"
      role="img"
      aria-label={`Call IQ over your last ${recent.length - 1} calls: ${recent[0]} to ${recent[recent.length - 1]}`}
    >
      <polyline
        points={points}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
