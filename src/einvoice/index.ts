import type { Doc, Settings } from '../domain/types';

export interface RenderedDocument {
  /** PDF-Datei. Rechnungen: PDF/A-3 mit eingebetteter XML (ZUGFeRD/Factur-X). */
  pdf: Uint8Array;
  /** Die E-Rechnungs-XML (CII). null bei Angeboten und Entwürfen. */
  xml: string | null;
}

/**
 * Erzeugt das PDF zu einem Beleg. Die schweren Bibliotheken werden erst hier
 * nachgeladen, damit die App schnell startet.
 */
export async function renderDocument(doc: Doc, settings: Settings, opts: { draft?: boolean } = {}): Promise<RenderedDocument> {
  const [{ buildCii }, { buildPdf }] = await Promise.all([import('./cii'), import('./pdf')]);
  const isEInvoice = doc.kind === 'rechnung' && !opts.draft;
  const xml = isEInvoice ? buildCii(doc, settings) : null;
  const pdf = await buildPdf(doc, settings, { xml, draft: !!opts.draft });
  return { pdf, xml };
}
