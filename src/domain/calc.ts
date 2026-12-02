import type { Cents, Doc, LineItem, VatMode } from './types';

/**
 * Berechnung nach den Regeln der EN 16931 (BR-CO-10 bis BR-CO-17):
 * Jede Position wird auf Cent gerundet, die Steuer wird je Steuergruppe
 * aus der gerundeten Bemessungsgrundlage berechnet, nicht je Position.
 */

/** Umsatzsteuer-Kategorie nach UNTDID 5305. */
export type VatCategory = 'S' | 'Z' | 'E' | 'AE' | 'O';

/** Kaufmännische Rundung auf ganze Zahlen, stabil gegen Binärfehler (1.005 * 100). */
export function roundHalfUp(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(value) + 1e-9);
}

export function toCents(euro: number): Cents {
  return roundHalfUp(euro * 100);
}

export interface LineTotals {
  item: LineItem;
  /** Menge × Einzelpreis, gerundet */
  gross: Cents;
  /** Positionsrabatt */
  discount: Cents;
  /** Netto der Position (BT-131) */
  net: Cents;
  category: VatCategory;
  rate: number;
}

export interface VatGroup {
  category: VatCategory;
  rate: number;
  /** Summe der Positionen dieser Gruppe */
  lineNet: Cents;
  /** Anteil am Gesamtrabatt (BT-92) */
  allowance: Cents;
  /** Bemessungsgrundlage (BT-116) */
  basis: Cents;
  /** Steuerbetrag (BT-117) */
  tax: Cents;
}

export interface Totals {
  lines: LineTotals[];
  /** Optionale Positionen (nur Angebote), nicht in den Summen enthalten */
  optionalLines: LineTotals[];
  groups: VatGroup[];
  /** Summe der Positionen (BT-106) */
  lineTotal: Cents;
  /** Summe der Nachlässe auf Belegebene (BT-107) */
  allowanceTotal: Cents;
  /** Nettosumme (BT-109) */
  net: Cents;
  /** Umsatzsteuer gesamt (BT-110) */
  tax: Cents;
  /** Bruttosumme (BT-112) */
  gross: Cents;
  /** Bereits gezahlt (BT-113) */
  prepaid: Cents;
  /** Zahlbetrag (BT-115) */
  due: Cents;
  /** Skontobetrag, falls Skonto vereinbart */
  skonto: Cents;
}

export function vatCategory(mode: VatMode, rate: number): VatCategory {
  if (mode === 'kleinunternehmer') return 'E';
  if (mode === 'reverse-charge') return 'AE';
  return rate > 0 ? 'S' : 'Z';
}

function lineTotals(item: LineItem, mode: VatMode): LineTotals {
  const gross = toCents(item.quantity * item.unitPrice);
  const discount = item.discountPercent ? roundHalfUp((gross * item.discountPercent) / 100) : 0;
  const rate = mode === 'standard' ? item.vatRate : 0;
  return { item, gross, discount, net: gross - discount, category: vatCategory(mode, rate), rate };
}

export function calcTotals(doc: Pick<Doc, 'items' | 'vatMode' | 'discountPercent' | 'prepaid' | 'skontoPercent'>): Totals {
  const all = doc.items.map((i) => lineTotals(i, doc.vatMode));
  const lines = all.filter((l) => !l.item.optional);
  const optionalLines = all.filter((l) => l.item.optional);

  const map = new Map<string, VatGroup>();
  for (const l of lines) {
    const key = `${l.category}|${l.rate}`;
    let g = map.get(key);
    if (!g) {
      g = { category: l.category, rate: l.rate, lineNet: 0, allowance: 0, basis: 0, tax: 0 };
      map.set(key, g);
    }
    g.lineNet += l.net;
  }
  const groups = [...map.values()].sort((a, b) => b.rate - a.rate);
  for (const g of groups) {
    g.allowance = doc.discountPercent ? roundHalfUp((g.lineNet * doc.discountPercent) / 100) : 0;
    g.basis = g.lineNet - g.allowance;
    g.tax = roundHalfUp((g.basis * g.rate) / 100);
  }

  const lineTotal = lines.reduce((s, l) => s + l.net, 0);
  const allowanceTotal = groups.reduce((s, g) => s + g.allowance, 0);
  const net = lineTotal - allowanceTotal;
  const tax = groups.reduce((s, g) => s + g.tax, 0);
  const gross = net + tax;
  const prepaid = (doc.prepaid ?? []).reduce((s, p) => s + p.paid, 0);
  const due = gross - prepaid;
  const skonto = doc.skontoPercent ? roundHalfUp((due * doc.skontoPercent) / 100) : 0;
  return { lines, optionalLines, groups, lineTotal, allowanceTotal, net, tax, gross, prepaid, due, skonto };
}

/** Cent → "1234.56" (für XML) */
export function centsToDecimal(c: Cents): string {
  const sign = c < 0 ? '-' : '';
  const abs = Math.abs(c);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Cent → "1.234,56 €" */
export function formatMoney(c: Cents, withSymbol = true): string {
  const sign = c < 0 ? '-' : '';
  const abs = Math.abs(c);
  const euros = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${euros},${String(abs % 100).padStart(2, '0')}${withSymbol ? ' €' : ''}`;
}

/** Entfernt überflüssige Nullen hinter dem Komma ("1.50" → "1.5", "30" bleibt "30"). */
const trimZeros = (s: string): string => (s.includes('.') ? s.replace(/\.?0+$/, '') : s);

/** Zahl → deutsche Schreibweise ohne unnötige Nullen, z. B. 1,5 */
export function formatNumber(n: number, maxDecimals = 4): string {
  const fixed = trimZeros(n.toFixed(maxDecimals));
  const [int, dec] = fixed.split('.');
  const intFmt = int!.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return dec ? `${intFmt},${dec}` : intFmt;
}

/** Zahl → XML-Dezimalzahl ohne Exponent und ohne unnötige Nullen */
export function decimal(n: number, maxDecimals = 4): string {
  const s = trimZeros(n.toFixed(maxDecimals));
  return s === '-0' ? '0' : s;
}

export function formatDate(iso?: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
