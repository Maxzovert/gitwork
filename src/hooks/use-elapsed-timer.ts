"use client";

import { useEffect, useState } from "react";

/** Format milliseconds as m:ss (or h:mm:ss when ≥ 1 hour). */
export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Live elapsed clock while `active` is true.
 * Pass `startedAt` to anchor to a server timestamp (e.g. indexing job).
 */
export function useElapsedTimer(
  active: boolean,
  startedAt?: Date | string | number | null,
) {
  const [now, setNow] = useState(() => Date.now());
  const [localStart, setLocalStart] = useState<number | null>(null);

  useEffect(() => {
    if (!active) {
      setLocalStart(null);
      return;
    }
    if (startedAt == null) {
      setLocalStart(Date.now());
    }
  }, [active, startedAt]);

  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [active]);

  if (!active) {
    return { elapsedMs: 0, label: "0:00" };
  }

  const startMs =
    startedAt != null
      ? new Date(startedAt).getTime()
      : (localStart ?? Date.now());
  const elapsedMs = Number.isNaN(startMs) ? 0 : Math.max(0, now - startMs);

  return { elapsedMs, label: formatElapsed(elapsedMs) };
}
