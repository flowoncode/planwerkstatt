import { SCHEMA_VERSION, type Database, type Settings } from './types';

export function defaultSettings(): Settings {
  return {
    company: { name: '', street: '', zip: '', city: '', country: 'DE', email: '', iban: '' },
    vatMode: 'standard',
    defaultVatRate: 19,
    paymentDays: 14,
    offerValidDays: 30,
    invoiceNumberPattern: 'RE-{JJJJ}-{NR:4}',
    offerNumberPattern: 'AN-{JJJJ}-{NR:4}',
    counters: {},
    profile: 'en16931',
    introInvoice: 'für meine Leistungen erlaube ich mir, wie folgt abzurechnen:',
    outroInvoice: 'Vielen Dank für die gute Zusammenarbeit.',
    introOffer: 'vielen Dank für Ihre Anfrage. Gerne biete ich Ihnen folgende Leistungen an:',
    outroOffer: 'Ich freue mich auf Ihre Rückmeldung.',
    accentColor: '#1f3a5f',
    layout: 'klassisch',
    retentionNoteAlways: false,
  };
}

export function emptyDatabase(): Database {
  return {
    schemaVersion: SCHEMA_VERSION,
    revision: 0,
    savedAt: new Date().toISOString(),
    settings: defaultSettings(),
    customers: [],
    docs: [],
    catalog: [],
  };
}

/**
 * Prüft einen geladenen Datenbestand und hebt ihn auf das aktuelle Schema.
 * Wirft einen Fehler, statt mit kaputten Daten weiterzuarbeiten.
 * Neue Schemaversionen werden hier schrittweise ergänzt (if (v < 2) {...}).
 */
export function migrate(raw: unknown): Database {
  if (!raw || typeof raw !== 'object') throw new Error('Die Datei enthält keine gültigen Daten.');
  const db = raw as Partial<Database>;
  if (typeof db.schemaVersion !== 'number' || !Array.isArray(db.docs) || !Array.isArray(db.customers) || !db.settings) {
    throw new Error('Die Datei ist keine Datendatei dieser App.');
  }
  if (db.schemaVersion > SCHEMA_VERSION) {
    throw new Error('Die Datei stammt aus einer neueren Version der App. Bitte die App aktualisieren.');
  }
  const defaults = defaultSettings();
  return {
    schemaVersion: SCHEMA_VERSION,
    revision: db.revision ?? 0,
    writeId: db.writeId,
    savedAt: db.savedAt ?? new Date().toISOString(),
    settings: { ...defaults, ...db.settings, company: { ...defaults.company, ...db.settings.company } },
    customers: db.customers,
    docs: db.docs,
    catalog: db.catalog ?? [],
  };
}
