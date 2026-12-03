import { useState } from 'preact/hooks';
import { emptyCustomer, saveCustomer } from '../../domain/actions';
import type { Customer } from '../../domain/types';
import { Dialog } from './Dialog';
import { Checkbox, NumberField, SelectField, TextArea, TextField } from './fields';
import { COUNTRY_OPTIONS } from './settingsForms';

export function CustomerForm({ customer, onChange }: { customer: Customer; onChange: (customer: Customer) => void }) {
  const text = (key: keyof Customer & string, label: string, cls: string, extra: { type?: 'email'; hint?: string; autoFocus?: boolean } = {}) => (
    <TextField label={label} class={cls} value={customer[key] as string | undefined} onInput={(v) => onChange({ ...customer, [key]: v })} {...extra} />
  );
  return (
    <div class="form-grid">
      {text('name', 'Name / Firma', 'span-4', { autoFocus: !customer.name })}
      {text('number', 'Kundennummer', 'span-2')}
      {text('addition', 'Zusatz (z. B. Ansprechpartner)', 'span-6')}
      {text('street', 'Straße und Hausnummer', 'span-6')}
      {text('zip', 'PLZ', 'span-1')}
      {text('city', 'Ort', 'span-3')}
      <SelectField label="Land" class="span-2" value={customer.country} options={COUNTRY_OPTIONS} onChange={(country) => onChange({ ...customer, country })} />
      {text('email', 'E-Mail', 'span-3', { type: 'email' })}
      {text('vatId', 'USt-IdNr.', 'span-3')}
      {text('buyerReference', 'Leitweg-ID / Käuferreferenz', 'span-4', { hint: 'Nur für Rechnungen an Behörden (XRechnung) nötig.' })}
      <NumberField
        label="Zahlungsziel"
        class="span-2"
        optional
        suffix="Tage"
        maxDecimals={0}
        placeholder="Standard"
        value={customer.paymentDays}
        onChange={(paymentDays) => onChange({ ...customer, paymentDays })}
      />
      <div class="span-6">
        <Checkbox
          label="Privatperson (z. B. private Bauherren)"
          checked={!!customer.isPrivate}
          onChange={(isPrivate) => onChange({ ...customer, isPrivate })}
        />
        <p class="field-hint">Rechnungen erhalten dann den gesetzlichen Hinweis auf die zweijährige Aufbewahrungspflicht.</p>
      </div>
      <TextArea label="Notizen (nur intern)" class="span-6" value={customer.notes} onInput={(notes) => onChange({ ...customer, notes })} />
    </div>
  );
}

/** Kunden direkt aus dem Beleg heraus anlegen. */
export function NewCustomerDialog({ onSaved, onClose }: { onSaved: (customer: Customer) => void; onClose: () => void }) {
  const [customer, setCustomer] = useState(emptyCustomer);
  return (
    <Dialog
      title="Neuer Kunde"
      size="wide"
      onClose={onClose}
      footer={
        <>
          <button type="button" class="btn" onClick={onClose}>
            Abbrechen
          </button>
          <button
            type="button"
            class="btn btn-primary"
            disabled={!customer.name.trim()}
            onClick={() => {
              saveCustomer(customer);
              onSaved(customer);
            }}
          >
            Kunde anlegen
          </button>
        </>
      }
    >
      <CustomerForm customer={customer} onChange={setCustomer} />
    </Dialog>
  );
}
