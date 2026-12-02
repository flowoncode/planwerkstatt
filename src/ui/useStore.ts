import { useEffect, useReducer, useRef } from 'preact/hooks';
import { getState, subscribe, type AppState } from '../storage/store';

/** Liest einen Ausschnitt des App-Zustands und rendert neu, sobald er sich ändert. */
export function useStore<T>(selector: (state: AppState) => T): T {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const value = selector(getState());
  const latest = useRef({ selector, value });
  latest.current = { selector, value };
  useEffect(() => {
    const check = (): void => {
      const { selector, value } = latest.current;
      if (!Object.is(selector(getState()), value)) rerender(0);
    };
    // Änderungen zwischen dem ersten Rendern und dem Anmelden nicht verpassen.
    check();
    return subscribe(check);
  }, []);
  return value;
}
