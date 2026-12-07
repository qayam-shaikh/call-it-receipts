import type { Settings } from "../engine/types";

interface Props {
  playing: boolean;
  speed: Settings["speed"];
  fastForwarding: boolean;
  atEnd: boolean;
  onPlayingChange: (playing: boolean) => void;
  onSpeedChange: (speed: Settings["speed"]) => void;
  onNextOver: () => void;
}

/** Replay transport controls. Fast-forward is intentionally disabled mid-run. */
export default function ReplayControls({
  playing,
  speed,
  fastForwarding,
  atEnd,
  onPlayingChange,
  onSpeedChange,
  onNextOver,
}: Props) {
  return (
    <section className="mt-4 flex items-center gap-2" aria-label="Playback controls">
      <button
        type="button"
        onClick={() => onPlayingChange(!playing)}
        disabled={fastForwarding}
        className="flex h-11 min-w-11 items-center justify-center rounded-app-sm border border-line bg-surface px-4 disabled:opacity-50"
        aria-label={playing ? "Pause replay" : "Play replay"}
      >
        {playing ? "Ⅱ" : "▶"}
      </button>
      <div className="flex rounded-app-sm border border-line bg-surface p-1">
        {([1, 2, 4] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onSpeedChange(value)}
            className={`h-9 min-w-11 rounded-lg px-2 font-mono text-xs ${
              speed === value ? "bg-accent text-ink" : "text-muted"
            }`}
          >
            {value}×
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={onNextOver}
        disabled={fastForwarding || atEnd}
        className="ml-auto h-11 rounded-app-sm border border-line bg-surface px-3 text-sm disabled:opacity-50"
      >
        Next over
      </button>
    </section>
  );
}
