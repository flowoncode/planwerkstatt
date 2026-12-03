/**
 * Fachliche Aktionen. Die Oberfläche ruft nur diese Funktionen auf und
 * verändert den Datenbestand nie direkt.
 */
import { renderDocument } from '../einvoice';
import { safeFileName } from '../storage/fs';
import { getState, saveDocumentFile, update, withIssueLock } from '../storage/store';
import { addDays, calcTotals, today } from './calc';
import { peekNumber, takeNumber } from './numbering';
import type { CatalogItem, Customer, Doc, DocKind, DocStatus, InvoiceType, LineItem, PrepaidRef, Settings } from './types';
import { validateDoc, type Problem } from './validate';

export const newId = (): string => crypto.randomUUID();

const now = (): string => new Date().toISOString();

/** Ausgestellte Belege sind unveränderlich (GoBD); nur Entwürfe dürfen bearbeitet werden. */
export const isEditable = (doc: Doc): boolean => doc.status === 'entwurf';

export { INVOICE_TYPE_LABEL, docTitle } from './labels';

// ---------- Einstellungen ----------

export function saveSettings(patch: Partial<Settings>): void {
  update((db) => {
    db.settings = { ...db.settings, ...patch, company: { ...db.settings.company, ...(patch.company ?? {}) } };
  });
}

// ---------- Kunden ----------

export function emptyCustomer(): Customer {
  return { id: newId(), name: '', street: '', zip: '', city: '', country: 'DE' };
}

export function saveCustomer(customer: Customer): void {
  update((db) => {
    const i = db.customers.findIndex((c) => c.id === customer.id);
    if (i >= 0) db.customers[i] = customer;
    else db.customers.push(customer);
    // Entwürfe folgen den Stammdaten, ausgestellte Belege behalten ihre Kopie.
    for (const d of db.docs) if (d.customerId === customer.id && d.status === 'entwurf') d.customer = customer;
  });
}

/** Löscht einen Kunden; wird er in Belegen verwendet, wird er nur archiviert. */
export function deleteCustomer(id: string): void {
  update((db) => {
    if (db.docs.some((d) => d.customerId === id)) {
      const c = db.customers.find((c) => c.id === id);
      if (c) c.archived = true;
    } else {
      db.customers = db.customers.filter((c) => c.id !== id);
    }
  });
}

// ---------- Leistungskatalog ----------

export function saveCatalogItem(item: CatalogItem): void {
  update((db) => {
    const i = db.catalog.findIndex((c) => c.id === item.id);
    if (i >= 0) db.catalog[i] = item;
    else db.catalog.push(item);
  });
}

export function deleteCatalogItem(id: string): void {
  update((db) => {
    db.catalog = db.catalog.filter((c) => c.id !== id);
  });
}

// ---------- Belege ----------

export function emptyItem(settings: Settings): LineItem {
  return { id: newId(), title: '', quantity: 1, unit: 'HUR', unitPrice: 0, vatRate: settings.defaultVatRate };
}

/** Neuen Entwurf anlegen und speichern. */
export function createDoc(kind: DocKind, opts: { customerId?: string; invoiceType?: InvoiceType } = {}): Doc {
  const { settings, customers } = getState().db;
  const customer = customers.find((c) => c.id === opts.customerId) ?? emptyCustomer();
  const date = today();
  const isInvoice = kind === 'rechnung';
  const doc: Doc = {
    id: newId(),
    kind,
    invoiceType: isInvoice ? (opts.invoiceType ?? 'rechnung') : undefined,
    status: 'entwurf',
    number: '',
    date,
    dueDate: addDays(date, isInvoice ? (customer.paymentDays ?? settings.paymentDays) : settings.offerValidDays),
    serviceFrom: isInvoice ? date : undefined,
    customerId: opts.customerId ?? '',
    customer,
    subject: '',
    intro: isInvoice ? settings.introInvoice : settings.introOffer,
    outro: isInvoice ? settings.outroInvoice : settings.outroOffer,
    items: [emptyItem(settings)],
    vatMode: settings.vatMode,
    createdAt: now(),
    updatedAt: now(),
  };
  update((db) => void db.docs.push(doc));
  return doc;
}

/** Entwurf speichern. Ausgestellte Belege werden nicht verändert. */
export function saveDoc(doc: Doc): void {
  update((db) => {
    const i = db.docs.findIndex((d) => d.id === doc.id);
    if (i < 0) return;
    if (!isEditable(db.docs[i]!)) throw new Error('Ausgestellte Belege können nicht mehr geändert werden.');
    const customer = db.customers.find((c) => c.id === doc.customerId);
    db.docs[i] = { ...doc, customer: customer ?? doc.customer, status: 'entwurf', number: '', updatedAt: now() };
  });
}

/** Nur Entwürfe lassen sich löschen; ausgestellte Rechnungen werden storniert. */
export function deleteDoc(id: string): void {
  update((db) => {
    const d = db.docs.find((d) => d.id === id);
    if (d && (isEditable(d) || d.kind === 'angebot')) db.docs = db.docs.filter((x) => x.id !== id);
  });
}

function copyAsDraft(src: Doc, patch: Partial<Doc>): Doc {
  const { settings, customers } = getState().db;
  const date = today();
  const kind = patch.kind ?? src.kind;
  const customer = customers.find((c) => c.id === src.customerId) ?? src.customer;
  const doc: Doc = {
    ...structuredClone(src),
    id: newId(),
    status: 'entwurf',
    number: '',
    date,
    dueDate: addDays(date, kind === 'rechnung' ? (customer.paymentDays ?? settings.paymentDays) : settings.offerValidDays),
    customer,
    items: src.items.map((i) => ({ ...i, id: newId() })),
    paidAt: undefined,
    issuedAt: undefined,
    files: undefined,
    sourceDocId: undefined,
    createdAt: now(),
    updatedAt: now(),
    ...patch,
  };
  update((db) => void db.docs.push(doc));
  return doc;
}

export function duplicateDoc(id: string): Doc | null {
  const src = getState().db.docs.find((d) => d.id === id);
  if (!src) return null;
  return copyAsDraft(src, src.kind === 'rechnung' ? { serviceFrom: today(), serviceTo: undefined, prepaid: undefined } : {});
}

/** Aus einem Angebot einen Rechnungsentwurf erzeugen (optionale Positionen entfallen). */
export function offerToInvoice(id: string, invoiceType: InvoiceType = 'rechnung'): Doc | null {
  const { db } = getState();
  const src = db.docs.find((d) => d.id === id && d.kind === 'angebot');
  if (!src) return null;
  const doc = copyAsDraft(src, {
    kind: 'rechnung',
    invoiceType,
    serviceFrom: today(),
    intro: db.settings.introInvoice,
    outro: db.settings.outroInvoice,
    sourceDocId: src.id,
  });
  update((d) => {
    const copy = d.docs.find((x) => x.id === doc.id)!;
    copy.items = copy.items.filter((i) => !i.optional);
    const offer = d.docs.find((x) => x.id === id)!;
    if (offer.status !== 'entwurf') offer.status = 'angenommen';
  });
  return getState().db.docs.find((x) => x.id === doc.id) ?? doc;
}

/** Stornorechnung zu einer ausgestellten Rechnung als Entwurf anlegen. */
export function createStorno(id: string): Doc | null {
  const src = getState().db.docs.find((d) => d.id === id && d.kind === 'rechnung' && d.status !== 'entwurf');
  if (!src) return null;
  return copyAsDraft(src, {
    invoiceType: 'storno',
    subject: `Storno zu Rechnung ${src.number}`,
    precedingNumber: src.number,
    precedingDate: src.date,
    sourceDocId: src.id,
    intro: `hiermit storniere ich die Rechnung ${src.number} vollständig.`,
    outro: '',
    prepaid: undefined,
    skontoPercent: undefined,
    skontoDays: undefined,
  });
}

/** Ausgestellte Abschlagsrechnungen desselben Kunden als Vorschlag für eine Schlussrechnung. */
export function prepaidCandidates(doc: Doc): PrepaidRef[] {
  return getState()
    .db.docs.filter(
      (d) =>
        d.kind === 'rechnung' &&
        d.invoiceType === 'abschlag' &&
        d.customerId === doc.customerId &&
        (d.status === 'ausgestellt' || d.status === 'bezahlt') &&
        (!doc.project || !d.project || d.project === doc.project),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => {
      const { gross, tax } = calcTotals(d);
      return { number: d.number, date: d.date, gross, tax, paid: d.status === 'bezahlt' ? gross : 0 };
    });
}

export function checkDoc(doc: Doc): Problem[] {
  return validateDoc(doc, getState().db.settings);
}

/** Ablagepfad eines Belegs im Datenordner, z. B. "Rechnungen/2026/RE-2026-0001 Müller.pdf". */
export function documentPath(doc: Doc, ext: 'pdf' | 'xml'): string {
  const folder = doc.kind === 'rechnung' ? 'Rechnungen' : 'Angebote';
  const name = safeFileName(`${doc.number} ${doc.customer.name}`.slice(0, 80));
  return `${folder}/${doc.date.slice(0, 4)}/${name}.${ext}`;
}

/** Gibt es diese Belegnummer schon? Jede Nummer darf nur einmal vergeben werden. */
const numberTaken =
  (docs: Doc[], kind: DocKind) =>
  (number: string): boolean =>
    docs.some((d) => d.kind === kind && d.number === number);

export function previewNumber(doc: Doc): string {
  const { db } = getState();
  return peekNumber(db.settings, doc.kind, doc.date, numberTaken(db.docs, doc.kind));
}

/** Ausstellen setzt den verbundenen Datenordner voraus, sobald der Browser Ordner beherrscht. */
export function issueBlocker(): string | null {
  const { status, name } = getState().folder;
  if (status === 'none') return 'Bitte zuerst den Datenordner wählen. Ausgestellte Belege werden dort abgelegt.';
  if (status === 'locked') return `Bitte zuerst den Zugriff auf den Datenordner „${name ?? ''}“ erneuern. Ausgestellte Belege werden dort abgelegt.`;
  return null;
}

/**
 * Beleg ausstellen: Pflichtangaben prüfen, fortlaufende Nummer vergeben, PDF (und
 * bei Rechnungen die E-Rechnungs-XML) erzeugen, im Ordner ablegen und den Beleg
 * festschreiben. Schlägt die Erzeugung fehl, wird keine Nummer verbraucht.
 * Läuft unter einer Sperre, damit zwei Fenster nie dieselbe Nummer vergeben.
 */
export async function issueDoc(id: string): Promise<{ doc: Doc; pdf: Uint8Array; savedTo: string | null }> {
  const blocker = issueBlocker();
  if (blocker) throw new Error(blocker);
  return withIssueLock(async () => {
    // Erst hier lesen: withIssueLock hat den Stand eben mit dem Ordner abgeglichen.
    const { db } = getState();
    const draft = db.docs.find((d) => d.id === id);
    if (!draft) throw new Error('Beleg nicht gefunden.');
    if (!isEditable(draft)) throw new Error('Der Beleg ist bereits ausgestellt.');
    const customer = db.customers.find((c) => c.id === draft.customerId) ?? draft.customer;
    const candidate: Doc = { ...structuredClone(draft), customer: structuredClone(customer) };
    const errors = validateDoc(candidate, db.settings).filter((p) => p.level === 'error');
    if (errors.length) throw new Error(errors.map((e) => e.message).join('\n'));
    if (candidate.invoiceType === 'storno' && candidate.sourceDocId) {
      const orig = db.docs.find((x) => x.id === candidate.sourceDocId);
      if (orig?.status === 'storniert') throw new Error(`Die Rechnung ${orig.number} ist bereits storniert.`);
    }

    const { number, counters } = takeNumber(db.settings, candidate.kind, candidate.date, numberTaken(db.docs, candidate.kind));
    candidate.number = number;
    candidate.status = candidate.kind === 'rechnung' ? 'ausgestellt' : 'versendet';
    candidate.issuedAt = now();
    candidate.updatedAt = now();
    const { logo: _logo, ...company } = db.settings.company;
    candidate.issuer = {
      company: structuredClone(company),
      profile: db.settings.profile,
      accentColor: db.settings.accentColor,
      layout: db.settings.layout,
      retentionNoteAlways: db.settings.retentionNoteAlways,
    };

    const { pdf, xml } = await renderDocument(candidate, db.settings);
    const pdfPath = await saveDocumentFile(documentPath(candidate, 'pdf'), pdf, { mime: 'application/pdf' });
    let xmlPath: string | null = null;
    if (xml && db.settings.profile === 'xrechnung') {
      try {
        xmlPath = await saveDocumentFile(documentPath(candidate, 'xml'), xml, { mime: 'application/xml' });
      } catch (e) {
        // Das PDF liegt schon im Ordner: Beleg trotzdem festschreiben, sonst bliebe ein PDF ohne Beleg zurück.
        console.error('XML nicht abgelegt', e);
      }
    }
    candidate.files = { pdf: pdfPath ?? undefined, xml: xmlPath ?? undefined };

    update((d) => {
      d.settings.counters = counters;
      const i = d.docs.findIndex((x) => x.id === id);
      d.docs[i] = candidate;
      if (candidate.invoiceType === 'storno' && candidate.sourceDocId) {
        const orig = d.docs.find((x) => x.id === candidate.sourceDocId);
        if (orig) orig.status = 'storniert';
      }
    });
    return { doc: candidate, pdf, savedTo: pdfPath };
  });
}

/** Einstellungen, mit denen ein Beleg erzeugt wird: bei ausgestellten Belegen die damals gültigen. */
function settingsFor(doc: Doc): Settings {
  const { settings } = getState().db;
  if (doc.status === 'entwurf' || !doc.issuer) return settings;
  const { layout = settings.layout, retentionNoteAlways = settings.retentionNoteAlways, ...issuer } = doc.issuer;
  return { ...settings, ...issuer, layout, retentionNoteAlways, company: { ...issuer.company, logo: settings.company.logo } };
}

/** PDF eines Belegs erzeugen, ohne etwas zu verändern (Vorschau bzw. erneuter Export). */
export async function renderPdf(doc: Doc): Promise<{ pdf: Uint8Array; xml: string | null }> {
  return renderDocument(doc, settingsFor(doc), { draft: doc.status === 'entwurf' });
}

export function setStatus(id: string, status: DocStatus, paidAt?: string): void {
  update((db) => {
    const d = db.docs.find((x) => x.id === id);
    if (!d || d.status === 'entwurf') return;
    d.status = status;
    d.paidAt = status === 'bezahlt' ? (paidAt ?? today()) : undefined;
    d.updatedAt = now();
  });
}

/** Ist eine ausgestellte Rechnung überfällig? */
export function isOverdue(doc: Doc): boolean {
  return doc.kind === 'rechnung' && doc.status === 'ausgestellt' && !!doc.dueDate && doc.dueDate < today();
}
