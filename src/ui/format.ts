import { isOverdue } from '../domain/actions';
import { calcTotals, formatNumber } from '../domain/calc';
import type { Cents, Doc, DocStatus, VatMode } from '../domain/types';

/**
 * Liest eine Zahl in deutscher Schreibweise ("1.234,56", "1,5", "12").
 * Ein einzelner Punkt ohne Komma gilt nur dann als Tausenderpunkt, wenn genau drei Ziffern folgen.
 */
export function parseGermanNumber(input: string): number | null {
  let s = input.replace(/[\s€%]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Zahl für Eingabefelder: deutsche Schreibweise mit mindestens `min` Nachkommastellen. */
export function formatDecimal(n: number, min: number, max: number): string {
  // formatNumber kürzt bei 0 Nachkommastellen auch Nullen ganzer Zahlen (30 → "3"); deshalb hier vorab runden.
  const s = max === 0 ? formatNumber(Math.round(n), 1) : formatNumber(n, max);
  const decimals = s.includes(',') ? s.length - s.indexOf(',') - 1 : 0;
  if (decimals >= min) return s;
  return (decimals === 0 ? `${s},` : s) + '0'.repeat(min - decimals);
}

export const STATUS_LABEL: Record<DocStatus, string> = {
  entwurf: 'Entwurf',
  versendet: 'Versendet',
  angenommen: 'Angenommen',
  abgelehnt: 'Abgelehnt',
  ausgestellt: 'Offen',
  bezahlt: 'Bezahlt',
  storniert: 'Storniert',
};

export type Tone = 'neutral' | 'info' | 'ok' | 'danger' | 'muted';

/** Status, wie er in Listen erscheint; überfällige Rechnungen werden eigens ausgewiesen. */
export function displayStatus(doc: Doc): { key: DocStatus | 'ueberfaellig'; label: string; tone: Tone } {
  if (isOverdue(doc)) return { key: 'ueberfaellig', label: 'Überfällig', tone: 'danger' };
  const tones: Record<DocStatus, Tone> = {
    entwurf: 'neutral',
    versendet: 'info',
    angenommen: 'ok',
    abgelehnt: 'muted',
    ausgestellt: 'info',
    bezahlt: 'ok',
    storniert: 'muted',
  };
  return { key: doc.status, label: STATUS_LABEL[doc.status], tone: tones[doc.status] };
}

export const VAT_MODE_LABEL: Record<VatMode, string> = {
  standard: 'Regelbesteuerung',
  kleinunternehmer: 'Kleinunternehmer (§ 19 UStG)',
  'reverse-charge': 'Reverse-Charge (§ 13b UStG)',
};

export const VAT_RATES = [19, 7, 0];

export const COUNTRIES: Record<string, string> = {
  DE: 'Deutschland',
  AT: 'Österreich',
  CH: 'Schweiz',
  BE: 'Belgien',
  DK: 'Dänemark',
  ES: 'Spanien',
  FR: 'Frankreich',
  GB: 'Vereinigtes Königreich',
  IT: 'Italien',
  LI: 'Liechtenstein',
  LU: 'Luxemburg',
  NL: 'Niederlande',
  PL: 'Polen',
  SE: 'Schweden',
  CZ: 'Tschechien',
  US: 'USA',
};

/** Hat die Rechnung einen Umsatz ausgelöst? (Entwürfe, stornierte Rechnungen und Stornos zählen nicht.) */
const countsAsRevenue = (d: Doc): boolean =>
  d.kind === 'rechnung' && (d.status === 'ausgestellt' || d.status === 'bezahlt') && d.invoiceType !== 'storno';

/**
 * Netto-Umsatz eines Belegs für die Übersicht. Bei Schlussrechnungen wird der Netto-Anteil
 * der bereits gestellten Abschlagsrechnungen abgezogen, damit nichts doppelt zählt.
 */
export function revenueNet(doc: Doc): Cents {
  if (!countsAsRevenue(doc)) return 0;
  const t = calcTotals(doc);
  if (doc.invoiceType !== 'schluss' || t.gross === 0) return t.net;
  const prepaidGross = (doc.prepaid ?? []).reduce((sum, p) => sum + p.gross, 0);
  return t.net - Math.round((prepaidGross * t.net) / t.gross);
}

export const byDateDesc = (a: Doc, b: Doc): number =>
  b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

export function timeOfDay(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
