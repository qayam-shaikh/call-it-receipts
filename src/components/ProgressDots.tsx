import { progressDots } from "../lib/progress";

export default function ProgressDots({
  used,
  total,
}: {
  used: number;
  total: number;
}) {
  const dots = progressDots(used, total);
  if (!dots) return null;
  return (
    <div
      className="mt-2 flex gap-1"
      role="img"
      aria-label={`${Math.min(used, total)} of ${total} balls bowled`}
    >
      {dots.map((filled, index) => (
        <span
          key={index}
          className={`h-2 w-2 rounded-full transition-transform duration-150 ${
            filled ? "scale-100 bg-accent" : "scale-75 bg-line"
          }`}
        />
      ))}
    </div>
  );
}
