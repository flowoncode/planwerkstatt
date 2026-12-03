import { readFileSync } from 'node:fs';
import { defaultSettings } from '../src/domain/defaults';
import type { Customer, Doc, LineItem, Settings } from '../src/domain/types';
import type { Fonts } from '../src/einvoice/fonts';

export const fonts = (): Fonts => ({
  regular: new Uint8Array(readFileSync('src/einvoice/fonts/Inter-Regular.ttf')),
  bold: new Uint8Array(readFileSync('src/einvoice/fonts/Inter-SemiBold.ttf')),
});

export function settings(patch: Partial<Settings> = {}): Settings {
  const s = defaultSettings();
  return {
    ...s,
    company: {
      name: 'Architekturbüro Anna Beispiel',
      tagline: 'Dipl.-Ing. Architektin · Mitglied der Architektenkammer Baden-Württemberg',
      contactName: 'Anna Beispiel',
      street: 'Lindenstraße 12',
      zip: '70173',
      city: 'Stuttgart',
      country: 'DE',
      phone: '+49 711 1234567',
      email: 'buero@beispiel-architektur.example',
      website: 'www.beispiel-architektur.example',
      taxNumber: '99/123/45678',
      vatId: 'DE123456789',
      registration: 'Architektenliste Nr. 12345',
      bankName: 'Musterbank Stuttgart',
      iban: 'DE89 3704 0044 0532 0130 00',
      bic: 'COBADEFFXXX',
    },
    ...patch,
  };
}

/** Einstellungen im Brief-Layout mit Briefkopf, Spalte rechts und Aufbewahrungshinweis auf jeder Rechnung. */
export function brief(patch: Partial<Settings> = {}): Settings {
  const s = settings();
  return {
    ...s,
    layout: 'brief',
    retentionNoteAlways: true,
    accentColor: '#88ba2e',
    company: {
      ...s.company,
      mobile: '+49 170 1234567',
      fax: '+49 711 1234568',
      taxOffice: 'Finanzamt Stuttgart',
      place: 'Bad Cannstatt',
      logo: `data:image/png;base64,${readFileSync('tests/briefkopf.png').toString('base64')}`,
    },
    ...patch,
  };
}

export const customer = (patch: Partial<Customer> = {}): Customer => ({
  id: 'k1',
  number: 'K-1001',
  name: 'Bauherrengemeinschaft Müller & Söhne GmbH',
  addition: 'Herr Jörg Müller',
  street: 'Am Weißen Stein 5',
  zip: '70469',
  city: 'Stuttgart',
  country: 'DE',
  email: 'j.mueller@bauherr.example',
  buyerReference: '04011000-12345-06',
  ...patch,
});

const item = (n: number, patch: Partial<LineItem>): LineItem => ({
  id: `i${n}`,
  title: `Position ${n}`,
  quantity: 1,
  unit: 'LS',
  unitPrice: 100,
  vatRate: 19,
  ...patch,
});

export function invoice(patch: Partial<Doc> = {}): Doc {
  return {
    id: 'd1',
    kind: 'rechnung',
    invoiceType: 'rechnung',
    status: 'ausgestellt',
    number: 'RE-2026-0001',
    date: '2026-12-02',
    dueDate: '2026-12-16',
    serviceFrom: '2026-11-01',
    serviceTo: '2026-11-30',
    customerId: 'k1',
    customer: customer(),
    subject: 'Honorar Leistungsphasen 1–3, Neubau Einfamilienhaus',
    project: 'Neubau EFH Müller, Am Weißen Stein 5',
    orderReference: 'Architektenvertrag vom 15.03.2026',
    intro: 'für meine Leistungen erlaube ich mir, wie folgt abzurechnen:',
    outro: 'Vielen Dank für die gute Zusammenarbeit.',
    items: [
      item(1, { title: 'Leistungsphase 1 – Grundlagenermittlung', description: 'Honorar gemäß Vertrag, 2 % des Gesamthonorars von 84.000,00 €', unitPrice: 1680 }),
      item(2, { title: 'Leistungsphase 2 – Vorplanung', description: '7 % des Gesamthonorars', unitPrice: 5880 }),
      item(3, { title: 'Leistungsphase 3 – Entwurfsplanung', description: '15 % des Gesamthonorars, Leistungsstand 60 %', quantity: 0.6, unitPrice: 12600 }),
      item(4, { title: 'Besondere Leistungen: Bestandsaufnahme', description: 'Aufmaß vor Ort <inkl. Anfahrt> & Dokumentation', quantity: 12.5, unit: 'HUR', unitPrice: 95, discountPercent: 10 }),
      item(5, { title: 'Nebenkostenpauschale', description: '5 % auf das Honorar', unitPrice: 756 }),
    ],
    vatMode: 'standard',
    createdAt: '2026-12-02T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    ...patch,
  };
}

/** Die geprüften Beispielbelege: Name → [Beleg, Einstellungen] */
export function samples(): Record<string, [Doc, Settings]> {
  const many = Array.from({ length: 38 }, (_, i) =>
    item(i + 1, {
      title: `Leistung ${i + 1}: Planungsbesprechung und Abstimmung`,
      description: i % 3 === 0 ? 'Ausführliche Beschreibung der erbrachten Leistung, die über mehrere Zeilen läuft, um den Zeilenumbruch und den Seitenwechsel innerhalb der Tabelle zu prüfen.' : undefined,
      quantity: 1.25 + i,
      unit: 'HUR',
      unitPrice: 87.5,
      vatRate: i % 5 === 0 ? 7 : 19,
    }),
  );
  return {
    standard: [invoice(), settings()],
    rabatt_skonto: [invoice({ number: 'RE-2026-0002', discountPercent: 3, skontoPercent: 2, skontoDays: 7 }), settings()],
    mehrere_steuersaetze_mehrseitig: [invoice({ number: 'RE-2026-0003', items: many, serviceTo: undefined }), settings()],
    kleinunternehmer: [
      invoice({ number: 'RE-2026-0004', vatMode: 'kleinunternehmer' }),
      settings({ vatMode: 'kleinunternehmer', company: { ...settings().company, vatId: undefined } }),
    ],
    reverse_charge: [
      invoice({
        number: 'RE-2026-0005',
        vatMode: 'reverse-charge',
        customer: customer({ name: 'Bau & Plan AG', street: 'Bahnhofstrasse 1', zip: '6020', city: 'Innsbruck', country: 'AT', vatId: 'ATU12345678' }),
      }),
      settings(),
    ],
    abschlag: [invoice({ number: 'RE-2026-0006', invoiceType: 'abschlag', subject: '1. Abschlagsrechnung Leistungsphasen 1–2', items: invoice().items.slice(0, 2) }), settings()],
    schluss: [
      invoice({
        number: 'RE-2026-0007',
        invoiceType: 'schluss',
        subject: 'Schlussrechnung Leistungsphasen 1–3',
        prepaid: [
          { number: 'RE-2026-0006', date: '2026-10-01', gross: 899640, tax: 143640, paid: 899640 },
          { number: 'RE-2026-0008', date: '2026-11-01', gross: 500000, tax: 79832, paid: 400000 },
        ],
      }),
      settings(),
    ],
    storno: [
      invoice({ number: 'RE-2026-0009', invoiceType: 'storno', subject: 'Storno zu Rechnung RE-2026-0001', precedingNumber: 'RE-2026-0001', precedingDate: '2026-12-02', intro: 'hiermit storniere ich die Rechnung RE-2026-0001 vollständig.' }),
      settings(),
    ],
    xrechnung: [invoice({ number: 'RE-2026-0010', skontoPercent: 2, skontoDays: 10 }), settings({ profile: 'xrechnung' })],
    brief: [
      invoice({ number: '26-1041', subject: '', project: 'Umbau Wohnhaus Müller, Am Weißen Stein 5', orderReference: undefined, intro: '', outro: 'Herzlichen Dank für Ihren Auftrag, bei weiteren Fragen stehe ich Ihnen gerne zur Verfügung.', customer: customer({ number: undefined, buyerReference: undefined, isPrivate: true }), items: [item(1, { title: 'Planungsleistungen nach Aufwand', quantity: 39.25, unit: 'HUR', unitPrice: 78 })] }),
      brief(),
    ],
    brief_pauschal_ohne_logo: [
      invoice({ number: '26-1042', subject: '', intro: '', customer: customer({ number: undefined, buyerReference: undefined }), items: [item(1, { title: 'Bauantrag, Pauschal', unitPrice: 2500 })] }),
      brief({ company: { ...brief().company, logo: undefined } }),
    ],
    brief_mehrseitig: [invoice({ number: '26-1043', items: many, serviceTo: undefined, skontoPercent: 2, skontoDays: 7 }), brief()],
    brief_schluss: [
      invoice({ number: '26-1044', invoiceType: 'schluss', subject: 'Schlussrechnung Leistungsphasen 1–3', prepaid: [{ number: '26-1040', date: '2026-10-01', gross: 899640, tax: 143640, paid: 899640 }] }),
      brief(),
    ],
    brief_storno: [
      invoice({ number: '26-1045', invoiceType: 'storno', subject: 'Storno zu Rechnung 26-1041', precedingNumber: '26-1041', precedingDate: '2026-12-02', intro: 'hiermit storniere ich die Rechnung 26-1041 vollständig.', outro: '' }),
      brief(),
    ],
    minimal: [
      invoice({
        number: 'RE-2026-0011',
        subject: '',
        project: undefined,
        orderReference: undefined,
        serviceTo: undefined,
        customer: customer({ number: undefined, addition: undefined, email: undefined, buyerReference: undefined }),
        items: [item(1, { title: 'Beratung', quantity: 3, unit: 'HUR', unitPrice: 33.335 })],
      }),
      settings({ company: { name: 'A. Beispiel', street: 'Weg 1', zip: '70173', city: 'Stuttgart', country: 'DE', email: 'a@b.example', iban: 'DE89370400440532013000', taxNumber: '99/123/45678' } }),
    ],
  };
}
