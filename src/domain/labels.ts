import type { Cents, Doc, InvoiceType, PrepaidRef } from './types';

export const INVOICE_TYPE_LABEL: Record<InvoiceType, string> = {
  rechnung: 'Rechnung',
  abschlag: 'Abschlagsrechnung',
  schluss: 'Schlussrechnung',
  storno: 'Stornorechnung',
};

export function docTitle(doc: Pick<Doc, 'kind' | 'invoiceType'>): string {
  return doc.kind === 'angebot' ? 'Angebot' : INVOICE_TYPE_LABEL[doc.invoiceType ?? 'rechnung'];
}

/**
 * Hinweis auf die Aufbewahrungspflicht nach § 14 Abs. 4 Satz 1 Nr. 9 UStG. Er ist Pflicht, wenn eine
 * Leistung im Zusammenhang mit einem Grundstück (dazu zählen Architektenleistungen) an eine
 * Privatperson berechnet wird; diese muss die Rechnung zwei Jahre aufbewahren (§ 14b Abs. 1 Satz 5 UStG).
 * Mit always (Einstellung „auf jeder Rechnung“) steht er unabhängig vom Kunden auf jeder Rechnung.
 */
export function retentionNote(doc: Doc, always = false): string | null {
  if (doc.kind !== 'rechnung' || !(always || doc.customer?.isPrivate)) return null;
  return 'Der private Leistungsempfänger hat diese Rechnung zwei Jahre aufzubewahren.';
}

/** Datum ausgeschrieben, z. B. "30. Oktober 2026". */
export function formatDateLong(iso?: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  const months = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  return `${Number(d)}. ${months[Number(m) - 1] ?? ''} ${y}`;
}

/** Zahlungshinweis einer Stornorechnung (im PDF und in der E-Rechnung gleichlautend). */
export const STORNO_TERMS = 'Ein bereits gezahlter Betrag wird erstattet oder verrechnet.';

/** Umsatzsteuer, die auf die tatsächlich erhaltene Zahlung einer Abschlagsrechnung entfällt (§ 14 Abs. 5 Satz 2 UStG). */
export function prepaidTax(p: PrepaidRef): Cents {
  if (p.tax === undefined || p.gross === 0) return 0;
  return p.paid === p.gross ? p.tax : Math.round((p.tax * p.paid) / p.gross);
}
