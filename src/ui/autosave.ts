import { useEffect, useRef } from 'preact/hooks';

/** Noch nicht gespeicherte Eingaben (z. B. im Beleg-Editor), die vor dem Schließen übernommen werden. */
const pending = new Set<() => void>();

export function flushPendingEdits(): void {
  for (const save of [...pending]) save();
}

/**
 * Verzögertes Speichern: `schedule(save)` merkt die jeweils letzte Fassung vor und
 * führt sie nach kurzer Pause aus – spätestens beim Verlassen der Ansicht oder der Seite.
 */
export function useDebouncedSave(delayMs = 500): { schedule: (save: () => void) => void; flush: () => void } {
  const ref = useRef<{ timer: ReturnType<typeof setTimeout>; run: () => void } | null>(null);
  const api = useRef({
    flush(): void {
      ref.current?.run();
    },
    schedule(save: () => void): void {
      if (ref.current) {
        clearTimeout(ref.current.timer);
        pending.delete(ref.current.run);
      }
      const run = (): void => {
        if (ref.current?.run !== run) return;
        clearTimeout(ref.current.timer);
        pending.delete(run);
        ref.current = null;
        save();
      };
      ref.current = { timer: setTimeout(run, delayMs), run };
      pending.add(run);
    },
  }).current;
  useEffect(() => api.flush, [api]);
  return api;
}
