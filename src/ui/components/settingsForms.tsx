import { today } from '../../domain/calc';
import { peekNumber } from '../../domain/numbering';
import type { Company, Settings, VatMode } from '../../domain/types';
import { COUNTRIES } from '../format';
import { SelectField, TextField } from './fields';

export const COUNTRY_OPTIONS = Object.entries(COUNTRIES).map(([code, name]) => [code, `${name} (${code})`] as const);

interface CompanyFormProps {
  company: Company;
  onChange: (company: Company) => void;
  /** Kurzfassung für die Ersteinrichtung */
  compact?: boolean;
}

/** Eigene Stammdaten (Rechnungssteller). */
export function CompanyForm({ company, onChange, compact }: CompanyFormProps) {
  const text = (key: keyof Company, label: string, extra: { type?: 'email' | 'tel'; hint?: string; class?: string; placeholder?: string } = {}) => (
    <TextField label={label} value={company[key]} onInput={(v) => onChange({ ...company, [key]: v })} {...extra} />
  );
  return (
    <div class="form-grid">
      {text('name', 'Name / Büro', { class: 'span-3' })}
      {text('tagline', 'Berufsbezeichnung', { class: 'span-3', placeholder: 'z. B. Architektin Dipl.-Ing.' })}
      {text('street', 'Straße und Hausnummer', { class: 'span-6' })}
      {text('zip', 'PLZ', { class: 'span-2' })}
      {text('city', 'Ort', { class: 'span-4' })}
      {!compact && (
        <SelectField label="Land" class="span-3" value={company.country} options={COUNTRY_OPTIONS} onChange={(country) => onChange({ ...company, country })} />
      )}
      {!compact && text('contactName', 'Ansprechpartner/in', { class: 'span-3' })}
      {text('email', 'E-Mail', { type: 'email', class: 'span-3' })}
      {text('phone', 'Telefon', { type: 'tel', class: 'span-3' })}
      {!compact && text('mobile', 'Mobil', { type: 'tel', class: 'span-3' })}
      {!compact && text('fax', 'Fax', { type: 'tel', class: 'span-3' })}
      {!compact && text('website', 'Webseite', { class: 'span-3' })}
      {!compact && text('registration', 'Kammer-Eintrag (Fußzeile)', { class: 'span-3', placeholder: 'z. B. Architektenkammer NRW, Nr. 12345' })}
      {text('taxNumber', 'Steuernummer', { class: 'span-3' })}
      {text('vatId', 'USt-IdNr.', { class: 'span-3', placeholder: 'DE123456789' })}
      {!compact && text('taxOffice', 'Finanzamt', { class: 'span-3', placeholder: 'z. B. Finanzamt Biberach' })}
      {!compact && text('place', 'Ort in der Datumszeile', { class: 'span-3', hint: 'Nur im Brief-Layout; leer = Ort der Anschrift.' })}
      {text('iban', 'IBAN', { class: 'span-3' })}
      {text('bic', 'BIC', { class: 'span-3' })}
      {text('bankName', 'Bank', { class: 'span-3' })}
      {!compact && text('accountHolder', 'Kontoinhaber/in (falls abweichend)', { class: 'span-3' })}
    </div>
  );
}

const TAX_MODES: ReadonlyArray<readonly [VatMode, string, string]> = [
  ['standard', 'Regelbesteuerung', 'Rechnungen weisen Umsatzsteuer aus (19 %, 7 % oder 0 %).'],
  ['kleinunternehmer', 'Kleinunternehmer (§ 19 UStG)', 'Es wird keine Umsatzsteuer berechnet; die Rechnung enthält den Hinweis auf § 19 UStG.'],
];

export function TaxModeChoice({ value, onChange }: { value: VatMode; onChange: (mode: VatMode) => void }) {
  return (
    <fieldset class="choice">
      <legend>Besteuerung</legend>
      {TAX_MODES.map(([mode, label, text]) => (
        <label key={mode} class="choice-option">
          <input type="radio" name="vatMode" checked={value === mode} onChange={() => onChange(mode)} />
          <span>
            <strong>{label}</strong>
            <small>{text}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

type PatternSettings = Pick<Settings, 'invoiceNumberPattern' | 'offerNumberPattern' | 'counters'>;

/** Nummernkreise mit Beispiel der nächsten Nummer. */
export function NumberPatternFields({ settings, onChange }: { settings: Settings; onChange: (patch: Partial<PatternSettings>) => void }) {
  return (
    <>
      <div class="form-grid">
        <TextField
          label="Rechnungsnummern"
          class="span-3"
          value={settings.invoiceNumberPattern}
          onInput={(invoiceNumberPattern) => onChange({ invoiceNumberPattern })}
          hint={`Nächste Nummer: ${peekNumber(settings, 'rechnung', today())}`}
        />
        <TextField
          label="Angebotsnummern"
          class="span-3"
          value={settings.offerNumberPattern}
          onInput={(offerNumberPattern) => onChange({ offerNumberPattern })}
          hint={`Nächste Nummer: ${peekNumber(settings, 'angebot', today())}`}
        />
      </div>
      <p class="muted small">
        Platzhalter: {'{JJJJ}'} Jahr, {'{JJ}'} Jahr zweistellig, {'{MM}'} Monat, {'{NR}'} laufende Nummer, {'{NR:4}'} mit führenden Nullen. Mit
        Jahr im Muster beginnt die Zählung jedes Jahr neu.
      </p>
    </>
  );
}
