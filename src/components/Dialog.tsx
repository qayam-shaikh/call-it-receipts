"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { trapTarget } from "../lib/focusTrap";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

// Only the top-most open dialog reacts to Esc and Tab.
const openDialogs: HTMLElement[] = [];

interface Props {
  onClose: () => void;
  className?: string;
  label?: string;
  labelledBy?: string;
  children: ReactNode;
}

/** Modal wrapper: focus moves in, Tab stays inside, Esc closes, focus returns. */
export default function Dialog({
  onClose,
  className = "",
  label,
  labelledBy,
  children,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const previous = document.activeElement as HTMLElement | null;
    openDialogs.push(root);
    const items = () => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
    (items()[0] ?? root).focus({ preventScroll: true });

    function onKeyDown(event: KeyboardEvent) {
      if (openDialogs[openDialogs.length - 1] !== root) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const list = items();
      const index = list.indexOf(document.activeElement as HTMLElement);
      const target = trapTarget(list.length, index, event.shiftKey);
      if (list.length === 0) {
        event.preventDefault();
        root!.focus({ preventScroll: true });
      } else if (target !== null) {
        event.preventDefault();
        list[target].focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const at = openDialogs.indexOf(root);
      if (at >= 0) openDialogs.splice(at, 1);
      previous?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      aria-labelledby={labelledBy}
      tabIndex={-1}
      className={`${className} outline-none`}
    >
      {children}
    </div>
  );
}
