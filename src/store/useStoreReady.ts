import { useEffect, useState } from "react";
import { hydrateStore } from "./useGameStore";

/**
 * False on the server and for the first client render, true once the saved
 * state is loaded. Gate state-dependent UI on it, and do not write to the
 * store before it is true: a write would overwrite the saved data.
 */
export function useStoreReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    hydrateStore()
      .catch(() => undefined)
      .then(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  return ready;
}
