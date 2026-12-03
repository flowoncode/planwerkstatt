import { calcTotals } from './calc';
import type { Doc, Settings } from './types';

export interface Problem {
  /** 'error' verhindert das Ausstellen, 'warning' ist nur ein Hinweis */
  level: 'error' | 'warning';
  message: string;
}

const compact = (s: string): string => s.replace(/\s/g, '').toUpperCase();

/** IBAN: Aufbau und Prüfziffer (ISO 13616, Modulo 97). */
export function isIban(value: string): boolean {
  const s = compact(value);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.startsWith('DE') && s.length !== 22) return false;
  let rest = 0;
  for (const ch of s.slice(4) + s.slice(0, 4)) {
    const digits = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}

/** USt-IdNr.: Ländercode plus 2 bis 12 Zeichen (EN 16931, BR-CO-09); für Deutschland DE und neun Ziffern. */
export function isVatId(value: string): boolean {
  const s = compact(value);
  if (s.startsWith('DE')) return /^DE\d{9}$/.test(s);
  return /^[A-Z]{2}[A-Z0-9+*]{2,12}$/.test(s);
}

export const isEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

/** Höchstens vier Nachkommastellen: mehr kann die E-Rechnung nicht tragen, die Summen wären dann unstimmig. */
const fitsFourDecimals = (n: number): boolean => Math.abs(n * 10000 - Math.round(n * 10000)) < 1e-6;

const isPercent = (n: number | undefined, max = 100): boolean => n === undefined || (Number.isFinite(n) && n >= 0 && n <= max);

/** Zeichen, die die Schrift im PDF nicht darstellen kann (Emoji, Symbole, nichtlateinische Schriften). */
const UNPRINTABLE = /\p{Extended_Pictographic}|[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;

/**
 * Prüft die Pflichtangaben nach § 14 Abs. 4 UStG und die Regeln der EN 16931 bzw. XRechnung,
 * bevor ein Beleg ausgestellt wird. Alles, was eine formal ungültige E-Rechnung ergäbe, ist ein Fehler.
 */
export function validateDoc(doc: Doc, settings: Settings): Problem[] {
  const p: Problem[] = [];
  const err = (message: string) => p.push({ level: 'error', message });
  const warn = (message: string) => p.push({ level: 'warning', message });
  const c = settings.company;
  const isInvoice = doc.kind === 'rechnung';
  const xrechnung = isInvoice && settings.profile === 'xrechnung';

  if (!c.name || !c.street || !c.zip || !c.city) err('Eigene Anschrift ist unvollständig (Einstellungen).');
  if (isInvoice) {
    if (!c.taxNumber && !c.vatId) err('Steuernummer oder USt-IdNr. fehlt (Einstellungen).');
    if (c.vatId && !isVatId(c.vatId)) err('Die eigene USt-IdNr. ist formal ungültig (Einstellungen). Sie beginnt mit dem Ländercode, z. B. DE123456789.');
    if (!c.email) err('Eigene E-Mail-Adresse fehlt (Einstellungen). Sie ist für die E-Rechnung Pflicht.');
    else if (!isEmail(c.email)) err('Die eigene E-Mail-Adresse ist formal ungültig (Einstellungen).');
    if (!c.iban) err('IBAN fehlt (Einstellungen).');
    else if (!isIban(c.iban)) err('Die IBAN in den Einstellungen ist ungültig (Aufbau oder Prüfziffer). Bitte auf Tippfehler prüfen.');
    if (c.bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(compact(c.bic))) err('Der BIC in den Einstellungen ist formal ungültig.');
    if (doc.vatMode === 'reverse-charge' && !c.vatId) err('Für Reverse-Charge wird die eigene USt-IdNr. benötigt.');
  }

  const k = doc.customer;
  if (!k?.name) err('Kunde fehlt.');
  else if (!k.street || !k.zip || !k.city || !k.country) err('Die Anschrift des Kunden ist unvollständig.');
  if (isInvoice) {
    if (doc.vatMode === 'reverse-charge' && !k?.vatId) err('Für Reverse-Charge wird die USt-IdNr. des Kunden benötigt.');
    if (k?.vatId && !isVatId(k.vatId)) err('Die USt-IdNr. des Kunden ist formal ungültig. Sie beginnt mit dem Ländercode, z. B. DE123456789.');
    if (k?.email && !isEmail(k.email)) err('Die E-Mail-Adresse des Kunden ist formal ungültig.');
    if (doc.vatMode === 'reverse-charge' && k?.country === 'DE') {
      warn('Reverse-Charge bei einem Kunden in Deutschland: Planungsleistungen fallen in der Regel nicht darunter. Bitte mit der Steuerberatung klären.');
    }
  }

  if (!doc.date) err('Belegdatum fehlt.');
  // Über die Oberfläche nicht erreichbar, aber über eine von Hand geänderte oder eingespielte Datendatei.
  for (const d of [doc.date, doc.dueDate, doc.serviceFrom, doc.serviceTo, doc.precedingDate]) {
    if (d && (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)))) err(`Das Datum „${d}“ ist ungültig.`);
  }
  for (const country of [c.country, k?.country]) {
    if (country && !/^[A-Z]{2}$/.test(country)) err(`Der Ländercode „${country}“ ist ungültig.`);
  }
  const billable = doc.items.filter((i) => !i.optional);
  if (billable.length === 0) err('Der Beleg hat keine Positionen.');
  doc.items.forEach((i, n) => {
    const pos = `Position ${n + 1}`;
    if (!i.title.trim()) err(`${pos}: Bezeichnung fehlt.`);
    if (!Number.isFinite(i.quantity) || i.quantity === 0) err(`${pos}: Menge fehlt.`);
    else if (!fitsFourDecimals(i.quantity)) err(`${pos}: Die Menge darf höchstens vier Nachkommastellen haben.`);
    if (!Number.isFinite(i.unitPrice) || i.unitPrice < 0) err(`${pos}: Einzelpreis ist ungültig.`);
    else if (!fitsFourDecimals(i.unitPrice)) err(`${pos}: Der Einzelpreis darf höchstens vier Nachkommastellen haben.`);
    if (!isPercent(i.discountPercent)) err(`${pos}: Der Rabatt muss zwischen 0 und 100 % liegen.`);
    if (!Number.isFinite(i.vatRate) || i.vatRate < 0 || i.vatRate > 100) err(`${pos}: Der Steuersatz ist ungültig.`);
    if (isInvoice && i.quantity < 0) err(`${pos}: Negative Mengen sind nicht zulässig. Für Korrekturen bitte eine Stornorechnung erstellen.`);
    if (isInvoice && doc.vatMode === 'standard' && i.vatRate === 0 && !i.optional) {
      warn(`${pos}: 0 % Umsatzsteuer ohne Befreiungsgrund. Für steuerfreie Leistungen bitte die passende Besteuerungsart wählen oder die Steuerberatung fragen.`);
    }
  });
  if (!isPercent(doc.discountPercent)) err('Der Gesamtrabatt muss zwischen 0 und 100 % liegen.');

  const hasSkontoPercent = doc.skontoPercent !== undefined && doc.skontoPercent !== 0;
  const hasSkontoDays = doc.skontoDays !== undefined && doc.skontoDays !== 0;
  if (hasSkontoPercent !== hasSkontoDays) err('Skonto: Bitte Prozentsatz und Tage beide angeben oder beide leer lassen.');
  if (hasSkontoPercent && !(doc.skontoPercent! > 0 && doc.skontoPercent! < 100)) err('Skonto: Der Prozentsatz muss größer als 0 und kleiner als 100 sein.');
  if (hasSkontoDays && !(Number.isInteger(doc.skontoDays) && doc.skontoDays! > 0)) err('Skonto: Die Frist muss eine ganze Zahl von Tagen sein.');

  const texts = [doc.subject, doc.project, doc.intro, doc.outro, k?.name, k?.addition, k?.street, k?.city, c.name, ...doc.items.flatMap((i) => [i.title, i.description])];
  if (texts.some((t) => t && UNPRINTABLE.test(t))) {
    warn('Der Beleg enthält Zeichen, die im PDF nicht darstellbar sind (z. B. Emoji oder Sonderzeichen). Sie erscheinen dort als Fragezeichen.');
  }

  if (isInvoice) {
    if (!doc.serviceFrom) err('Leistungsdatum bzw. Leistungszeitraum fehlt.');
    if (doc.serviceFrom && doc.serviceTo && doc.serviceTo < doc.serviceFrom) err('Das Ende des Leistungszeitraums liegt vor dem Beginn.');
    if (!doc.dueDate && doc.invoiceType !== 'storno') err('Das Fälligkeitsdatum fehlt.');
    if (doc.invoiceType === 'storno' && !doc.precedingNumber) err('Die Nummer der stornierten Rechnung fehlt.');
    if (xrechnung && !k?.buyerReference) err('Für XRechnung wird die Leitweg-ID bzw. Käuferreferenz des Kunden benötigt.');
    if (xrechnung && !c.phone) err('Für XRechnung wird die eigene Telefonnummer benötigt (Einstellungen).');
    else if (xrechnung && (c.phone!.match(/\d/g) ?? []).length < 3) err('Für XRechnung muss die eigene Telefonnummer mindestens drei Ziffern enthalten (Einstellungen).');
    if (xrechnung && !c.contactName && !c.name) err('Für XRechnung wird ein Ansprechpartner benötigt (Einstellungen).');
    if (xrechnung && !k?.email) err('Für XRechnung wird die E-Mail-Adresse des Kunden benötigt.');
    for (const pre of doc.prepaid ?? []) {
      const name = pre.number || 'ohne Nummer';
      if (!pre.number.trim()) err('Abschlagsrechnung: Die Nummer fehlt.');
      if (pre.gross <= 0) err(`Abschlagsrechnung ${name}: Der Bruttobetrag fehlt.`);
      if (pre.paid < 0 || pre.paid > pre.gross) err(`Abschlagsrechnung ${name}: Die erhaltene Zahlung muss zwischen 0 und dem Bruttobetrag liegen.`);
      if (doc.vatMode === 'standard' && pre.tax === undefined) {
        err(`Abschlagsrechnung ${name}: Die enthaltene Umsatzsteuer fehlt. Sie muss in der Schlussrechnung ausgewiesen werden (§ 14 Abs. 5 UStG).`);
      } else if (pre.tax !== undefined && (pre.tax < 0 || pre.tax >= pre.gross) && pre.gross > 0) {
        err(`Abschlagsrechnung ${name}: Die enthaltene Umsatzsteuer ist unplausibel.`);
      }
    }
    if (k?.isPrivate && settings.profile === 'xrechnung') warn('XRechnung ist für Behörden gedacht; der Kunde ist als Privatperson gekennzeichnet.');
    const t = calcTotals(doc);
    if (t.due < 0) warn('Der Zahlbetrag ist negativ (Überzahlung).');
    if (t.gross === 0) warn('Der Rechnungsbetrag ist 0,00 €.');
  }
  return p;
}
