import { calcTotals } from './calc';
import type { Doc, Settings } from './types';

export interface Problem {
  /** 'error' verhindert das Ausstellen, 'warning' ist nur ein Hinweis */
  level: 'error' | 'warning';
  message: string;
}

const isIban = (s: string): boolean => /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s.replace(/\s/g, '').toUpperCase());

/**
 * Prüft die Pflichtangaben nach § 14 Abs. 4 UStG und die Mindestangaben der EN 16931,
 * bevor ein Beleg ausgestellt wird.
 */
export function validateDoc(doc: Doc, settings: Settings): Problem[] {
  const p: Problem[] = [];
  const err = (message: string) => p.push({ level: 'error', message });
  const warn = (message: string) => p.push({ level: 'warning', message });
  const c = settings.company;
  const isInvoice = doc.kind === 'rechnung';

  if (!c.name || !c.street || !c.zip || !c.city) err('Eigene Anschrift ist unvollständig (Einstellungen).');
  if (isInvoice) {
    if (!c.taxNumber && !c.vatId) err('Steuernummer oder USt-IdNr. fehlt (Einstellungen).');
    if (!c.email) err('Eigene E-Mail-Adresse fehlt (Einstellungen). Sie ist für die E-Rechnung Pflicht.');
    if (!c.iban) err('IBAN fehlt (Einstellungen).');
    else if (!isIban(c.iban)) err('Die IBAN in den Einstellungen ist formal ungültig.');
    if (doc.vatMode === 'reverse-charge' && !c.vatId) err('Für Reverse-Charge wird die eigene USt-IdNr. benötigt.');
  }

  const k = doc.customer;
  if (!k?.name) err('Kunde fehlt.');
  else if (!k.street || !k.zip || !k.city || !k.country) err('Die Anschrift des Kunden ist unvollständig.');
  if (isInvoice && doc.vatMode === 'reverse-charge' && !k?.vatId) err('Für Reverse-Charge wird die USt-IdNr. des Kunden benötigt.');

  if (!doc.date) err('Belegdatum fehlt.');
  const billable = doc.items.filter((i) => !i.optional);
  if (billable.length === 0) err('Der Beleg hat keine Positionen.');
  doc.items.forEach((i, n) => {
    if (!i.title.trim()) err(`Position ${n + 1}: Bezeichnung fehlt.`);
    if (!Number.isFinite(i.quantity) || i.quantity === 0) err(`Position ${n + 1}: Menge fehlt.`);
    if (!Number.isFinite(i.unitPrice) || i.unitPrice < 0) err(`Position ${n + 1}: Einzelpreis ist ungültig.`);
    if (isInvoice && i.quantity < 0) err(`Position ${n + 1}: Negative Mengen sind nicht zulässig. Für Korrekturen bitte eine Stornorechnung erstellen.`);
  });

  if (isInvoice) {
    if (!doc.serviceFrom) err('Leistungsdatum bzw. Leistungszeitraum fehlt.');
    if (doc.serviceFrom && doc.serviceTo && doc.serviceTo < doc.serviceFrom) err('Das Ende des Leistungszeitraums liegt vor dem Beginn.');
    if (!doc.dueDate) warn('Kein Fälligkeitsdatum angegeben.');
    if (doc.invoiceType === 'storno' && !doc.precedingNumber) err('Die Nummer der stornierten Rechnung fehlt.');
    if (settings.profile === 'xrechnung' && !k?.buyerReference) err('Für XRechnung wird die Leitweg-ID bzw. Käuferreferenz des Kunden benötigt.');
    if (settings.profile === 'xrechnung' && !c.phone) err('Für XRechnung wird die eigene Telefonnummer benötigt (Einstellungen).');
    if (settings.profile === 'xrechnung' && !c.contactName && !c.name) err('Für XRechnung wird ein Ansprechpartner benötigt (Einstellungen).');
    if (settings.profile === 'xrechnung' && !k?.email) err('Für XRechnung wird die E-Mail-Adresse des Kunden benötigt.');
    const t = calcTotals(doc);
    if (t.due < 0) warn('Der Zahlbetrag ist negativ (Überzahlung).');
    if (t.gross === 0) warn('Der Rechnungsbetrag ist 0,00 €.');
  }
  return p;
}
