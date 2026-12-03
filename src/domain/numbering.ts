import type { DocKind, Settings } from './types';

/**
 * Fortlaufende Belegnummern. Muster-Platzhalter:
 * {JJJJ} Jahr vierstellig, {JJ} zweistellig, {MM} Monat, {NR} laufende Nummer,
 * {NR:4} laufende Nummer mit führenden Nullen.
 * Enthält das Muster ein Jahr, beginnt die Zählung jedes Jahr neu.
 */
export function counterKey(kind: DocKind, pattern: string, date: string): string {
  const perYear = /\{JJ(JJ)?\}/.test(pattern);
  return perYear ? `${kind}-${date.slice(0, 4)}` : kind;
}

export function formatNumberPattern(pattern: string, date: string, n: number): string {
  return pattern
    .replace(/\{JJJJ\}/g, date.slice(0, 4))
    .replace(/\{JJ\}/g, date.slice(2, 4))
    .replace(/\{MM\}/g, date.slice(5, 7))
    .replace(/\{NR(?::(\d+))?\}/g, (_m, w) => String(n).padStart(w ? Number(w) : 1, '0'));
}

function patternFor(settings: Settings, kind: DocKind): string {
  const p = kind === 'rechnung' ? settings.invoiceNumberPattern : settings.offerNumberPattern;
  return p.includes('{NR') ? p : `${p}{NR:4}`;
}

/** Vorschau der nächsten Nummer, ohne den Zähler zu verändern. */
export function peekNumber(settings: Settings, kind: DocKind, date: string, isTaken: (number: string) => boolean = () => false): string {
  return takeNumber(settings, kind, date, isTaken).number;
}

/**
 * Vergibt die nächste Nummer und liefert die aktualisierten Zählerstände. Nummern, die es laut
 * isTaken schon gibt (z. B. nach einem zurückgestellten Zähler), werden übersprungen.
 */
export function takeNumber(
  settings: Settings,
  kind: DocKind,
  date: string,
  isTaken: (number: string) => boolean = () => false,
): { number: string; counters: Record<string, number> } {
  const pattern = patternFor(settings, kind);
  const key = counterKey(kind, pattern, date);
  let n = (settings.counters[key] ?? 0) + 1;
  while (isTaken(formatNumberPattern(pattern, date, n))) n++;
  return { number: formatNumberPattern(pattern, date, n), counters: { ...settings.counters, [key]: n } };
}
