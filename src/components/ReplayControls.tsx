import type { Settings } from "../engine/types";
import type { FormEvent } from "react";

interface Props {
  playing: boolean;
  speed: Settings["speed"];
  fastForwarding: boolean;
  atEnd: boolean;
  debug: boolean;
  currentOver: number;
  onPlayingChange: (playing: boolean) => void;
  onSpeedChange: (speed: Settings["speed"]) => void;
  onNextOver: () => void;
  onJumpToOver: (over: number) => void;
}

/** Replay transport controls. Fast-forward is intentionally disabled mid-run. */
export default function ReplayControls({
  playing,
  speed,
  fastForwarding,
  atEnd,
  debug,
  currentOver,
  onPlayingChange,
  onSpeedChange,
  onNextOver,
  onJumpToOver,
}: Props) {
  function jump(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("over");
    const over = typeof value === "string" ? Number.parseInt(value, 10) : NaN;
    if (Number.isFinite(over)) onJumpToOver(over);
  }

  return (
    <section className="mt-4" aria-label="Playback controls">
      <div className="flex items-center gap-2">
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
      </div>
      {debug && (
        <form className="mt-2 flex items-center justify-end gap-2" onSubmit={jump}>
          <label className="text-xs text-muted" htmlFor="debug-over">
            Jump to over
          </label>
          <input
            id="debug-over"
            name="over"
            type="number"
            min="1"
            max="20"
            defaultValue={currentOver}
            className="h-9 w-14 rounded-app-sm border border-line bg-surface px-2 font-mono text-xs"
          />
          <button
            type="submit"
            className="h-9 rounded-app-sm border border-line px-3 text-xs"
          >
            Jump
          </button>
        </form>
      )}
    </section>
  );
}
