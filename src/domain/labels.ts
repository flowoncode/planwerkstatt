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
 */
export function retentionNote(doc: Doc): string | null {
  if (doc.kind !== 'rechnung' || !doc.customer?.isPrivate) return null;
  return 'Hinweis: Als Privatperson sind Sie verpflichtet, diese Rechnung, einen Zahlungsbeleg oder eine andere beweiskräftige Unterlage zwei Jahre lang aufzubewahren (§ 14b Abs. 1 Satz 5 UStG).';
}

/** Zahlungshinweis einer Stornorechnung (im PDF und in der E-Rechnung gleichlautend). */
export const STORNO_TERMS = 'Ein bereits gezahlter Betrag wird erstattet oder verrechnet.';

/** Umsatzsteuer, die auf die tatsächlich erhaltene Zahlung einer Abschlagsrechnung entfällt (§ 14 Abs. 5 Satz 2 UStG). */
export function prepaidTax(p: PrepaidRef): Cents {
  if (p.tax === undefined || p.gross === 0) return 0;
  return p.paid === p.gross ? p.tax : Math.round((p.tax * p.paid) / p.gross);
}
