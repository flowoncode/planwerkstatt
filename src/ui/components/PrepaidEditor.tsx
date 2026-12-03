import { toCents, today } from '../../domain/calc';
import type { PrepaidRef } from '../../domain/types';
import { NumberField, TextField } from './fields';

interface PrepaidEditorProps {
  prepaid: PrepaidRef[];
  onChange: (prepaid: PrepaidRef[]) => void;
  /** Ausgestellte Abschlagsrechnungen des Kunden als Vorschlag */
  candidates: PrepaidRef[];
}

/** Abschlagsrechnungen, die in der Schlussrechnung abgezogen werden. */
export function PrepaidEditor({ prepaid, onChange, candidates }: PrepaidEditorProps) {
  const patch = (index: number, p: Partial<PrepaidRef>) => onChange(prepaid.map((row, i) => (i === index ? { ...row, ...p } : row)));
  const missing = candidates.filter((c) => !prepaid.some((p) => p.number === c.number));
  return (
    <section class="card">
      <h2>Abschlagsrechnungen</h2>
      <p class="muted small">Bereits gestellte Abschlagsrechnungen werden mit Betrag und enthaltener Umsatzsteuer aufgeführt; die erhaltenen Zahlungen werden vom Rechnungsbetrag abgezogen.</p>
      {prepaid.length > 0 && (
        <div class="prepaid">
          <div class="prepaid-row prepaid-head" aria-hidden="true">
            <span>Nummer</span>
            <span>Datum</span>
            <span class="num">Bruttobetrag €</span>
            <span class="num">darin USt €</span>
            <span class="num">Erhaltene Zahlung €</span>
            <span />
          </div>
          {prepaid.map((row, index) => (
            <div class="prepaid-row" key={index} role="group" aria-label={`Abschlagsrechnung ${index + 1}`}>
              <TextField ariaLabel="Nummer der Abschlagsrechnung" value={row.number} onInput={(number) => patch(index, { number })} />
              <TextField type="date" ariaLabel="Datum der Abschlagsrechnung" value={row.date} onInput={(date) => patch(index, { date })} />
              <NumberField ariaLabel="Bruttobetrag" minDecimals={2} value={row.gross / 100} onChange={(v) => patch(index, { gross: toCents(v ?? 0) })} />
              <NumberField
                ariaLabel="Im Bruttobetrag enthaltene Umsatzsteuer"
                minDecimals={2}
                optional
                placeholder="Pflicht"
                value={row.tax === undefined ? undefined : row.tax / 100}
                onChange={(v) => patch(index, { tax: v === undefined ? undefined : toCents(v) })}
              />
              <NumberField ariaLabel="Erhaltene Zahlung" minDecimals={2} value={row.paid / 100} onChange={(v) => patch(index, { paid: toCents(v ?? 0) })} />
              <button
                type="button"
                class="btn btn-quiet btn-icon"
                aria-label="Abschlagsrechnung entfernen"
                title="Entfernen"
                onClick={() => onChange(prepaid.filter((_, i) => i !== index))}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      <div class="actions actions-start">
        <button type="button" class="btn" onClick={() => onChange([...prepaid, { number: '', date: today(), gross: 0, paid: 0 }])}>
          + Abschlagsrechnung
        </button>
        {missing.length > 0 && (
          <button type="button" class="btn" onClick={() => onChange([...prepaid, ...missing])}>
            {missing.length === 1 ? `${missing[0]!.number} übernehmen` : `${missing.length} Abschlagsrechnungen des Kunden übernehmen`}
          </button>
        )}
      </div>
    </section>
  );
}
