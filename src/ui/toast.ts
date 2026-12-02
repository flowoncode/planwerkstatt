/** Kurze Meldungen am unteren Rand (Erfolg, Fehler). */
export interface Toast {
  id: number;
  kind: 'info' | 'error';
  text: string;
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

const emit = (): void => listeners.forEach((fn) => fn());

export const getToasts = (): Toast[] => toasts;

export function subscribeToasts(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function dismissToast(id: number): void {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function showToast(text: string, kind: Toast['kind'] = 'info'): void {
  const id = nextId++;
  toasts = [...toasts, { id, kind, text }];
  emit();
  if (kind === 'info') setTimeout(() => dismissToast(id), 6000);
}

export const errorMessage = (e: unknown): string => (e instanceof Error && e.message ? e.message : String(e));

/** Führt eine Aktion aus und zeigt einen Fehler als Meldung, statt die App abstürzen zu lassen. */
export async function guarded(action: () => unknown, prefix = ''): Promise<void> {
  try {
    await action();
  } catch (e) {
    showToast(prefix + errorMessage(e), 'error');
  }
}
