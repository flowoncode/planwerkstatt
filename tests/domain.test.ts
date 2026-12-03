import { describe, expect, it } from 'vitest';
import { calcTotals, centsToDecimal, decimal, formatMoney, formatNumber, roundHalfUp, toCents } from '../src/domain/calc';
import { defaultSettings, emptyDatabase, migrate } from '../src/domain/defaults';
import { peekNumber, takeNumber } from '../src/domain/numbering';
import { prepaidTax, retentionNote } from '../src/domain/labels';
import type { Doc, Settings } from '../src/domain/types';
import { isIban, validateDoc } from '../src/domain/validate';
import { customer, invoice, settings } from './fixtures';

describe('Rundung und Formatierung', () => {
  it('rundet kaufmännisch und stabil gegen Binärfehler', () => {
    expect(toCents(1.005)).toBe(101);
    expect(toCents(0.145)).toBe(15);
    expect(toCents(-1.005)).toBe(-101);
    expect(roundHalfUp(2.5)).toBe(3);
    expect(toCents(3 * 33.335)).toBe(10001);
  });
  it('formatiert Beträge', () => {
    expect(formatMoney(123456789)).toBe('1.234.567,89 €');
    expect(formatMoney(-5)).toBe('-0,05 €');
    expect(centsToDecimal(-5)).toBe('-0.05');
    expect(centsToDecimal(100000)).toBe('1000.00');
    expect(formatNumber(1234.5)).toBe('1.234,5');
    expect(decimal(0.6)).toBe('0.6');
    expect(decimal(12600)).toBe('12600');
    expect(formatNumber(30, 0)).toBe('30');
    expect(decimal(100, 0)).toBe('100');
  });
});

describe('Summen nach EN 16931', () => {
  it('rechnet die Beispielrechnung', () => {
    const t = calcTotals(invoice());
    expect(t.lineTotal).toBe(1694475);
    expect(t.tax).toBe(321950);
    expect(t.gross).toBe(2016425);
    expect(t.due).toBe(t.gross);
  });
  it('berechnet die Steuer je Steuersatz aus der Gruppensumme, nicht je Position', () => {
    const items = [1, 2, 3].map((n) => ({ id: String(n), title: 'x', quantity: 1, unit: 'C62' as const, unitPrice: 0.33, vatRate: 19 }));
    const t = calcTotals({ items, vatMode: 'standard' });
    expect(t.net).toBe(99);
    expect(t.tax).toBe(19); // 0,99 × 19 % = 0,1881; je Position gerechnet wären es 3 × 0,06 = 0,18
    expect(t.gross).toBe(118);
  });
  it('verteilt den Gesamtrabatt auf die Steuergruppen und hält die Summenregeln ein', () => {
    const base = invoice();
    const items = [...base.items, { ...base.items[0]!, id: 'x', vatRate: 7, unitPrice: 333.33 }];
    const t = calcTotals({ ...base, items, discountPercent: 3.5 });
    expect(t.groups).toHaveLength(2);
    expect(t.allowanceTotal).toBe(t.groups.reduce((s, g) => s + g.allowance, 0));
    expect(t.net).toBe(t.lineTotal - t.allowanceTotal);
    expect(t.net).toBe(t.groups.reduce((s, g) => s + g.basis, 0));
    expect(t.gross).toBe(t.net + t.tax);
  });
  it('weist bei Kleinunternehmern und Reverse-Charge keine Steuer aus', () => {
    for (const vatMode of ['kleinunternehmer', 'reverse-charge'] as const) {
      const t = calcTotals({ ...invoice(), vatMode });
      expect(t.tax).toBe(0);
      expect(t.gross).toBe(t.net);
      expect(t.groups).toHaveLength(1);
    }
  });
  it('zieht erhaltene Abschlagszahlungen ab und lässt optionale Positionen aus', () => {
    const base = invoice();
    const t = calcTotals({ ...base, items: [...base.items, { ...base.items[0]!, id: 'o', optional: true }], prepaid: [{ number: 'A', date: '2026-01-01', gross: 500000, paid: 400000 }] });
    expect(t.gross).toBe(2016425);
    expect(t.due).toBe(1616425);
    expect(t.optionalLines).toHaveLength(1);
  });
});

describe('Nummernkreise', () => {
  it('zählt fortlaufend und beginnt je Jahr neu', () => {
    let s = defaultSettings();
    expect(peekNumber(s, 'rechnung', '2026-12-02')).toBe('RE-2026-0001');
    const a = takeNumber(s, 'rechnung', '2026-12-02');
    s = { ...s, counters: a.counters };
    expect(takeNumber(s, 'rechnung', '2026-12-31').number).toBe('RE-2026-0002');
    expect(takeNumber(s, 'rechnung', '2027-01-02').number).toBe('RE-2027-0001');
    expect(takeNumber(s, 'angebot', '2026-12-02').number).toBe('AN-2026-0001');
  });
  it('zählt ohne Jahr im Muster durchgehend', () => {
    const s = { ...defaultSettings(), invoiceNumberPattern: 'R{NR:3}', counters: { rechnung: 41 } };
    expect(takeNumber(s, 'rechnung', '2027-01-02').number).toBe('R042');
  });
});

describe('Prüfung vor dem Ausstellen', () => {
  it('lässt eine vollständige Rechnung durch', () => {
    expect(validateDoc(invoice(), settings()).filter((p) => p.level === 'error')).toEqual([]);
  });
  it('meldet fehlende Pflichtangaben', () => {
    const s = settings();
    const errors = validateDoc({ ...invoice(), serviceFrom: undefined, items: [] }, { ...s, company: { ...s.company, taxNumber: '', vatId: '', iban: 'DE00' } }).map((p) => p.message).join('\n');
    expect(errors).toMatch(/Steuernummer/);
    expect(errors).toMatch(/IBAN/);
    expect(errors).toMatch(/Leistungsdatum/);
    expect(errors).toMatch(/keine Positionen/);
  });
});

describe('Datendatei', () => {
  it('übernimmt gültige Daten und ergänzt neue Felder', () => {
    const db = emptyDatabase();
    const raw = JSON.parse(JSON.stringify(db));
    delete raw.catalog;
    delete raw.settings.accentColor;
    const m = migrate(raw);
    expect(m.catalog).toEqual([]);
    expect(m.settings.accentColor).toBe(defaultSettings().accentColor);
  });
  it('lehnt fremde und zu neue Dateien ab', () => {
    expect(() => migrate({ foo: 1 })).toThrow();
    expect(() => migrate(null)).toThrow();
    expect(() => migrate({ ...emptyDatabase(), schemaVersion: 999 })).toThrow(/neueren Version/);
  });
});

// Fälle aus der unabhängigen Prüfung vom 03.12.2026: Was eine ungültige E-Rechnung ergäbe, muss das Ausstellen sperren.
describe('Eingabeprüfung sperrt ungültige E-Rechnungen', () => {
  const errors = (doc: Doc, s: Settings = settings()) => validateDoc(doc, s).filter((p) => p.level === 'error').map((p) => p.message);
  const withCompany = (patch: Partial<Settings['company']>) => settings({ company: { ...settings().company, ...patch } });

  it('lässt die Beispielrechnung durch', () => {
    expect(errors(invoice())).toEqual([]);
  });
  it('USt-IdNr. ohne Ländercode', () => {
    expect(errors(invoice(), withCompany({ vatId: '123456789' })).join()).toMatch(/USt-IdNr/);
    expect(errors(invoice({ customer: customer({ vatId: '123456789' }) })).join()).toMatch(/USt-IdNr/);
  });
  it('IBAN mit falscher Prüfziffer', () => {
    expect(isIban('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(isIban('DE88 3704 0044 0532 0130 00')).toBe(false);
    expect(errors(invoice(), withCompany({ iban: 'DE88370400440532013000' })).join()).toMatch(/IBAN/);
  });
  it('Rabatt und Skonto außerhalb des gültigen Bereichs', () => {
    expect(errors(invoice({ discountPercent: 150 })).join()).toMatch(/Gesamtrabatt/);
    expect(errors(invoice({ skontoPercent: 2 })).join()).toMatch(/Skonto/);
    expect(errors(invoice({ skontoPercent: 2, skontoDays: 10.5 })).join()).toMatch(/ganze Zahl/);
    expect(errors(invoice({ skontoPercent: -2, skontoDays: 10 })).join()).toMatch(/Skonto/);
  });
  it('fehlende Fälligkeit und zu viele Nachkommastellen', () => {
    expect(errors(invoice({ dueDate: undefined })).join()).toMatch(/Fälligkeitsdatum/);
    const doc = invoice();
    doc.items[0]!.quantity = 0.33333;
    expect(errors(doc).join()).toMatch(/vier Nachkommastellen/);
  });
  it('Schlussrechnung: Abschlag ohne Umsatzsteuer', () => {
    const doc = invoice({ invoiceType: 'schluss', prepaid: [{ number: 'RE-1', date: '2026-10-01', gross: 59500, paid: 59500 }] });
    expect(errors(doc).join()).toMatch(/Umsatzsteuer fehlt/);
    doc.prepaid![0]!.tax = 9500;
    expect(errors(doc)).toEqual([]);
  });
  it('Hinweis auf die Aufbewahrungspflicht bei Privatpersonen', () => {
    expect(retentionNote(invoice())).toBeNull();
    expect(retentionNote(invoice({ customer: customer({ isPrivate: true }) }))).toMatch(/zwei Jahre/);
  });
  it('Umsatzsteuer auf eine Teilzahlung', () => {
    expect(prepaidTax({ number: 'RE-1', date: '2026-10-01', gross: 238000, tax: 38000, paid: 200000 })).toBe(31933);
  });
});
