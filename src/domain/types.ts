/**
 * Datenmodell. Geldbeträge sind immer ganze Cent (number, integer),
 * Mengen und Einzelpreise sind Dezimalzahlen. Datumswerte sind ISO-Strings "YYYY-MM-DD".
 */

export const SCHEMA_VERSION = 1;

export type Cents = number;
export type IsoDate = string;

/** Umsatzsteuer-Behandlung eines Belegs. */
export type VatMode =
  | 'standard' // Regelbesteuerung, Steuersatz je Position
  | 'kleinunternehmer' // § 19 UStG, keine Umsatzsteuer
  | 'reverse-charge'; // § 13b UStG, Steuerschuldnerschaft des Leistungsempfängers

export type UnitCode = 'HUR' | 'C62' | 'DAY' | 'LS' | 'MTK' | 'MTR' | 'KMT' | 'P1';

export const UNITS: Record<UnitCode, string> = {
  HUR: 'Std.',
  C62: 'Stk.',
  DAY: 'Tag',
  LS: 'pauschal',
  MTK: 'm²',
  MTR: 'm',
  KMT: 'km',
  P1: '%',
};

export interface Address {
  name: string;
  /** Zusatzzeile, z. B. Ansprechpartner oder Abteilung */
  addition?: string;
  street: string;
  zip: string;
  city: string;
  /** ISO 3166-1 alpha-2 */
  country: string;
}

/** Eigene Stammdaten (Rechnungssteller). */
export interface Company extends Address {
  /** Berufsbezeichnung / Zusatz unter dem Namen, z. B. "Architektin Dipl.-Ing." */
  tagline?: string;
  contactName?: string;
  phone?: string;
  mobile?: string;
  fax?: string;
  email: string;
  website?: string;
  /** Steuernummer (mindestens eine von taxNumber / vatId ist Pflicht) */
  taxNumber?: string;
  /** Umsatzsteuer-Identifikationsnummer, z. B. DE123456789 */
  vatId?: string;
  /** Zuständiges Finanzamt, z. B. "Finanzamt Biberach" (erscheint bei der Steuernummer) */
  taxOffice?: string;
  /** Ort für die Datumszeile im Brief-Layout, z. B. "Birkenhard"; leer = Ort der Anschrift */
  place?: string;
  /** Kammer-Eintrag o. Ä. für die Fußzeile */
  registration?: string;
  bankName?: string;
  iban: string;
  bic?: string;
  accountHolder?: string;
  /** Logo als Data-URL (PNG), optional. Im Brief-Layout der Briefkopf über die ganze Breite. */
  logo?: string;
}

export interface Customer extends Address {
  id: string;
  /** Kundennummer */
  number?: string;
  email?: string;
  vatId?: string;
  /** Leitweg-ID (Behörden) bzw. Käuferreferenz, BT-10 */
  buyerReference?: string;
  /** Zahlungsziel in Tagen, überschreibt die Voreinstellung */
  paymentDays?: number;
  notes?: string;
  /** Privatperson (kein Unternehmen): Rechnungen tragen den Hinweis auf die zweijährige Aufbewahrungspflicht. */
  isPrivate?: boolean;
  archived?: boolean;
}

export interface LineItem {
  id: string;
  /** Kurzbezeichnung (BT-153) */
  title: string;
  /** Beschreibung (BT-154), mehrzeilig */
  description?: string;
  quantity: number;
  unit: UnitCode;
  /** Netto-Einzelpreis in Euro (bis 4 Nachkommastellen) */
  unitPrice: number;
  /** Positionsrabatt in Prozent */
  discountPercent?: number;
  /** Steuersatz in Prozent (19, 7, 0). Nur bei VatMode 'standard' relevant. */
  vatRate: number;
  /** Bei Angeboten: optionale Position, zählt nicht zur Summe */
  optional?: boolean;
}

export type DocKind = 'angebot' | 'rechnung';

/**
 * Rechnungsart.
 * - rechnung: normale Rechnung (380)
 * - abschlag: Abschlagsrechnung (326 Teilrechnung, im Titel als Abschlagsrechnung bezeichnet)
 * - schluss: Schlussrechnung, zieht frühere Abschlagsrechnungen ab (380)
 * - storno: Stornorechnung / Rechnungskorrektur (381), verweist auf die Ursprungsrechnung
 */
export type InvoiceType = 'rechnung' | 'abschlag' | 'schluss' | 'storno';

export type DocStatus =
  | 'entwurf'
  // Angebote
  | 'versendet'
  | 'angenommen'
  | 'abgelehnt'
  // Rechnungen
  | 'ausgestellt'
  | 'bezahlt'
  | 'storniert';

/** Bereits gestellte Abschlagsrechnung, die in einer Schlussrechnung abgezogen wird. */
export interface PrepaidRef {
  /** Belegnummer der Abschlagsrechnung */
  number: string;
  date: IsoDate;
  /** Bruttobetrag der Abschlagsrechnung */
  gross: Cents;
  /** Darin enthaltene Umsatzsteuer (für den Ausweis nach § 14 Abs. 5 UStG), falls bekannt */
  tax?: Cents;
  /** Tatsächlich erhaltene Zahlung (wird vom Zahlbetrag abgezogen) */
  paid: Cents;
}

export interface Doc {
  id: string;
  kind: DocKind;
  invoiceType?: InvoiceType;
  status: DocStatus;
  /** Belegnummer. Leer, solange Entwurf; wird beim Ausstellen fortlaufend vergeben. */
  number: string;
  date: IsoDate;
  /** Angebot: gültig bis. Rechnung: fällig am. */
  dueDate?: IsoDate;
  /** Leistungsdatum bzw. Beginn des Leistungszeitraums */
  serviceFrom?: IsoDate;
  /** Ende des Leistungszeitraums (leer = Leistungsdatum ist ein einzelner Tag) */
  serviceTo?: IsoDate;
  customerId: string;
  /** Kopie der Kundendaten zum Zeitpunkt des Ausstellens (unveränderlich nach Festschreibung) */
  customer: Customer;
  /** Betreff, z. B. "Honorar Leistungsphasen 1–4" */
  subject: string;
  /** Projekt / Bauvorhaben (BT-11 Projektreferenz, erscheint im Kopf) */
  project?: string;
  /** Bestell-/Auftragsnummer des Kunden (BT-13) */
  orderReference?: string;
  /** Vertragsnummer (BT-12) */
  contractReference?: string;
  intro?: string;
  outro?: string;
  items: LineItem[];
  vatMode: VatMode;
  /** Gesamtrabatt in Prozent auf die Nettosumme */
  discountPercent?: number;
  /** Skonto: Prozent und Tage */
  skontoPercent?: number;
  skontoDays?: number;
  /** Schlussrechnung: abzuziehende Abschlagsrechnungen */
  prepaid?: PrepaidRef[];
  /** Storno: Nummer und Datum der Ursprungsrechnung (BT-25/BT-26) */
  precedingNumber?: string;
  precedingDate?: IsoDate;
  /** Rechnung: aus welchem Angebot entstanden */
  sourceDocId?: string;
  /** Zahlungseingang */
  paidAt?: IsoDate;
  /** Zeitpunkt der Festschreibung (ISO-Zeitstempel) */
  issuedAt?: string;
  /** Pfade der abgelegten Dateien relativ zum Datenordner */
  files?: { pdf?: string; xml?: string };
  /**
   * Eigene Stammdaten, Profil und Farbe zum Zeitpunkt des Ausstellens (ohne Logo). Damit sieht ein
   * später neu erzeugtes PDF so aus wie das Original, auch nach Umzug oder Bankwechsel.
   */
  issuer?: { company: Omit<Company, 'logo'>; profile: EInvoiceProfile; accentColor: string; layout?: DocLayout; retentionNoteAlways?: boolean };
  createdAt: string;
  updatedAt: string;
}

/** Wiederverwendbare Leistung / Artikelvorlage. */
export interface CatalogItem {
  id: string;
  title: string;
  description?: string;
  unit: UnitCode;
  unitPrice: number;
  vatRate: number;
}

export type EInvoiceProfile = 'en16931' | 'xrechnung';
export type DocLayout = 'klassisch' | 'brief';

export interface Settings {
  company: Company;
  vatMode: VatMode;
  defaultVatRate: number;
  paymentDays: number;
  offerValidDays: number;
  /** Nummernkreise; Platzhalter {JJJJ} {JJ} {MM} {NR} bzw. {NR:4} */
  invoiceNumberPattern: string;
  offerNumberPattern: string;
  /** Zuletzt vergebene laufende Nummer je Kreis und Jahr, z. B. { "rechnung-2026": 12 } */
  counters: Record<string, number>;
  /** Standardprofil der E-Rechnung */
  profile: EInvoiceProfile;
  introInvoice: string;
  outroInvoice: string;
  introOffer: string;
  outroOffer: string;
  /** Akzentfarbe im PDF als Hex, z. B. #1f3a5f */
  accentColor: string;
  /**
   * Aufbau der Belege: 'klassisch' mit Tabelle und Fußzeile, 'brief' wie ein Geschäftsbrief mit
   * Briefkopf über die ganze Breite und den eigenen Angaben in einer Spalte rechts.
   */
  layout: DocLayout;
  /** Hinweis auf die Aufbewahrungspflicht auf jeder Rechnung statt nur bei Privatkunden */
  retentionNoteAlways: boolean;
}

/** Vollständiger Datenbestand; genau so liegt er als daten.json im Datenordner. */
export interface Database {
  schemaVersion: number;
  /** Zähler, erhöht sich bei jedem Speichern */
  revision: number;
  /** Zufällige Kennung dieses Stands; daran erkennt die App fremde Änderungen im Ordner (fehlt in alten Dateien). */
  writeId?: string;
  savedAt: string;
  settings: Settings;
  customers: Customer[];
  docs: Doc[];
  catalog: CatalogItem[];
}
