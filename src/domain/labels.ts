import type { Doc, InvoiceType } from './types';

export const INVOICE_TYPE_LABEL: Record<InvoiceType, string> = {
  rechnung: 'Rechnung',
  abschlag: 'Abschlagsrechnung',
  schluss: 'Schlussrechnung',
  storno: 'Stornorechnung',
};

export function docTitle(doc: Pick<Doc, 'kind' | 'invoiceType'>): string {
  return doc.kind === 'angebot' ? 'Angebot' : INVOICE_TYPE_LABEL[doc.invoiceType ?? 'rechnung'];
}
