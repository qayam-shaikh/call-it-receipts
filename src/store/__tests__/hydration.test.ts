import { beforeEach, describe, expect, it, vi } from "vitest";
import { hydrateStore, persistOptions } from "../useGameStore";

beforeEach(() => {
  // Node has no localStorage; persist warns on every write. Keep output quiet.
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("hydration (T10)", () => {
  it("defers loading saved state until the client asks for it", () => {
    expect(persistOptions.skipHydration).toBe(true);
  });

  it("hydrates once per page load: every call shares one promise", async () => {
    const first = hydrateStore();
    expect(hydrateStore()).toBe(first);
    await expect(first).resolves.toBeUndefined();
  });
});
