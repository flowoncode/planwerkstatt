import { useEffect, useRef, useState } from 'preact/hooks';
import { checkDoc, deleteDoc, docTitle, issueBlocker, issueDoc, prepaidCandidates, previewNumber, renderPdf, saveDoc } from '../../domain/actions';
import { addDays, formatDate } from '../../domain/calc';
import type { Customer, Doc, VatMode } from '../../domain/types';
import { useDebouncedSave } from '../autosave';
import { NewCustomerDialog } from '../components/CustomerForm';
import { ConfirmDialog, Dialog } from '../components/Dialog';
import { NumberField, SelectField, TextArea, TextField } from '../components/fields';
import { ItemsEditor } from '../components/ItemsEditor';
import { PdfPreview } from '../components/PdfPreview';
import { PrepaidEditor } from '../components/PrepaidEditor';
import { Totals } from '../components/Totals';
import { VAT_MODE_LABEL } from '../format';
import { navigate } from '../router';
import { errorMessage, guarded, showToast } from '../toast';
import { useStore } from '../useStore';

const VAT_MODE_OPTIONS = Object.entries(VAT_MODE_LABEL) as Array<[VatMode, string]>;

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export const listPath = (doc: Doc): string => (doc.kind === 'rechnung' ? '/rechnungen' : '/angebote');

type Open = null | 'customer' | 'preview' | 'issue' | 'delete';

/** Editor für einen Entwurf. Änderungen werden nach kurzer Pause automatisch gespeichert. */
export function DocEditor({ initial }: { initial: Doc }) {
  const [draft, setDraft] = useState(initial);
  const latest = useRef(draft);
  const saver = useDebouncedSave();
  const customers = useStore((s) => s.db.customers);
  const settings = useStore((s) => s.db.settings);
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const [issueError, setIssueError] = useState('');

  // Der Kunde folgt immer den Stammdaten.
  const customer = customers.find((c) => c.id === draft.customerId) ?? draft.customer;
  const doc: Doc = { ...draft, customer };
  const isInvoice = doc.kind === 'rechnung';
  const isStorno = doc.invoiceType === 'storno';
  const isFinal = doc.invoiceType === 'schluss';
  const problems = checkDoc(doc);
  const errors = problems.filter((p) => p.level === 'error');
  const title = docTitle(doc);

  function change(patch: Partial<Doc>): void {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDraft(next);
    saver.schedule(() => void guarded(() => saveDoc(next), 'Speichern fehlgeschlagen: '));
  }

  function changeDate(date: string): void {
    const { date: old, dueDate } = latest.current;
    // Das Zahlungsziel bzw. die Gültigkeit wandert mit dem Belegdatum mit.
    change({ date, dueDate: date && old && dueDate ? addDays(date, daysBetween(old, dueDate)) : dueDate });
  }

  function selectCustomer(c: Customer): void {
    const { date } = latest.current;
    change({
      customerId: c.id,
      customer: c,
      dueDate: isInvoice && date ? addDays(date, c.paymentDays ?? settings.paymentDays) : latest.current.dueDate,
    });
  }

  // Schlussrechnung: Abschlagsrechnungen des Kunden einmalig vorschlagen.
  const candidates = isFinal ? prepaidCandidates(doc) : [];
  useEffect(() => {
    if (isFinal && latest.current.prepaid === undefined && candidates.length) change({ prepaid: candidates });
  }, [draft.customerId]);

  async function issue(): Promise<void> {
    setBusy(true);
    setIssueError('');
    try {
      saver.flush();
      const result = await issueDoc(draft.id);
      const name = `${title} ${result.doc.number}`;
      showToast(
        result.savedTo
          ? `${name} wurde ausgestellt. Das PDF liegt im Datenordner unter „${result.savedTo}“.`
          : `${name} wurde ausgestellt. Das PDF wurde heruntergeladen.`,
      );
    } catch (e) {
      setIssueError(errorMessage(e));
      setBusy(false);
      setOpen(null);
    }
  }

  function remove(): void {
    saver.flush();
    deleteDoc(draft.id);
    navigate(listPath(doc));
  }

  return (
    <div class="page page-doc">
      <header class="page-head sticky">
        <div>
          <a class="back" href={`#${listPath(doc)}`}>
            ← {isInvoice ? 'Rechnungen' : 'Angebote'}
          </a>
          <h1>
            {title} <span class="badge badge-neutral">Entwurf</span>
          </h1>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-quiet-danger" onClick={() => setOpen('delete')}>
            Löschen
          </button>
          <button type="button" class="btn" onClick={() => setOpen('preview')}>
            Vorschau
          </button>
          <button type="button" class="btn btn-primary" disabled={errors.length > 0} title={errors.length ? 'Bitte zuerst die fehlenden Angaben ergänzen.' : undefined} onClick={() => setOpen('issue')}>
            Ausstellen
          </button>
        </div>
      </header>

      {issueError && (
        <div class="notice notice-error" role="alert">
          <strong>Der Beleg konnte nicht ausgestellt werden.</strong> Er bleibt als Entwurf erhalten, es wurde keine Nummer vergeben.
          <span class="pre-line">{issueError}</span>
        </div>
      )}

      <section class="card">
        <div class="form-grid">
          <SelectField
            label="Kunde"
            class="span-4"
            value={draft.customerId}
            options={[
              ...(draft.customerId ? [] : [['', 'Bitte wählen …'] as const]),
              ...customers.filter((c) => !c.archived || c.id === draft.customerId).map((c) => [c.id, c.name] as const),
            ]}
            onChange={(id) => {
              const picked = customers.find((c) => c.id === id);
              if (picked) selectCustomer(picked);
            }}
          />
          <div class="span-2 field-side">
            <button type="button" class="btn" onClick={() => setOpen('customer')}>
              Neuer Kunde
            </button>
          </div>
          {draft.customerId && (
            <p class="span-6 address muted">
              {[customer.addition, customer.street, `${customer.zip} ${customer.city}`.trim()].filter(Boolean).join(' · ')}{' '}
              <a href={`#/kunden/${customer.id}`}>Kunde bearbeiten</a>
            </p>
          )}

          <TextField label={isInvoice ? 'Rechnungsdatum' : 'Angebotsdatum'} type="date" class="span-2" value={draft.date} onInput={changeDate} />
          <TextField label={isInvoice ? 'Fällig am' : 'Gültig bis'} type="date" class="span-2" value={draft.dueDate} onInput={(dueDate) => change({ dueDate: dueDate || undefined })} />
          <SelectField label="Umsatzsteuer" class="span-2" value={draft.vatMode} options={VAT_MODE_OPTIONS} onChange={(vatMode) => change({ vatMode })} />
          {isInvoice && (
            <>
              <TextField
                label="Leistungsdatum / Leistungsbeginn"
                type="date"
                class="span-2"
                value={draft.serviceFrom}
                onInput={(serviceFrom) => change({ serviceFrom: serviceFrom || undefined })}
              />
              <TextField
                label="Leistungsende (bei Zeitraum)"
                type="date"
                class="span-2"
                value={draft.serviceTo}
                onInput={(serviceTo) => change({ serviceTo: serviceTo || undefined })}
              />
              <span class="span-2" />
            </>
          )}
          <TextField label="Betreff" class="span-6" placeholder="z. B. Honorar Leistungsphasen 1–4" value={draft.subject} onInput={(subject) => change({ subject })} />
          <TextField label="Bauvorhaben / Projekt" class="span-4" value={draft.project} onInput={(project) => change({ project: project || undefined })} />
          <TextField
            label="Bestell- / Auftragsnummer des Kunden"
            class="span-2"
            value={draft.orderReference}
            onInput={(orderReference) => change({ orderReference: orderReference || undefined })}
          />
          {isStorno && (
            <p class="span-6 notice">
              Storniert die Rechnung <strong>{draft.precedingNumber}</strong> vom {formatDate(draft.precedingDate)}.
            </p>
          )}
          <TextArea label="Einleitungstext" class="span-6" value={draft.intro} onInput={(intro) => change({ intro })} />
        </div>
      </section>

      <section class="card">
        <h2>Positionen</h2>
        <ItemsEditor doc={doc} onChange={(items) => change({ items })} />
        <div class="summary">
          <div class="form-grid summary-fields">
            <NumberField
              label="Gesamtrabatt"
              class="span-2"
              optional
              suffix="%"
              placeholder="–"
              value={draft.discountPercent || undefined}
              onChange={(discountPercent) => change({ discountPercent })}
            />
            {isInvoice && !isStorno && (
              <>
                <NumberField label="Skonto" class="span-2" optional suffix="%" placeholder="–" value={draft.skontoPercent || undefined} onChange={(skontoPercent) => change({ skontoPercent })} />
                <NumberField
                  label="Skonto bei Zahlung in"
                  class="span-2"
                  optional
                  suffix="Tagen"
                  maxDecimals={0}
                  placeholder="–"
                  value={draft.skontoDays || undefined}
                  onChange={(skontoDays) => change({ skontoDays })}
                />
              </>
            )}
          </div>
          <Totals doc={doc} />
        </div>
      </section>

      {isFinal && <PrepaidEditor prepaid={draft.prepaid ?? []} candidates={candidates} onChange={(prepaid) => change({ prepaid })} />}

      <section class="card">
        <TextArea label="Schlusstext" value={draft.outro} onInput={(outro) => change({ outro })} />
      </section>

      {problems.length > 0 && (
        <section class="problems" aria-label="Hinweise zum Beleg">
          <h2>{errors.length ? 'Vor dem Ausstellen bitte ergänzen' : 'Hinweise'}</h2>
          <ul>
            {problems.map((p) => (
              <li key={p.message} class={`problem-${p.level}`}>
                {p.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {open === 'customer' && (
        <NewCustomerDialog
          onClose={() => setOpen(null)}
          onSaved={(c) => {
            selectCustomer(c);
            setOpen(null);
          }}
        />
      )}
      {open === 'preview' && (
        <Dialog title={`Vorschau ${title}`} size="full" onClose={() => setOpen(null)}>
          <PdfPreview load={() => renderPdf(doc).then((r) => r.pdf)} reloadKey={doc.id} fileName={`${title} Entwurf.pdf`} />
        </Dialog>
      )}
      {open === 'issue' && (
        <ConfirmDialog title={`${title} ausstellen`} confirmLabel="Ausstellen" busy={busy} onConfirm={() => void issue()} onClose={() => setOpen(null)}>
          <p>
            {isInvoice ? 'Die Rechnung' : 'Das Angebot'} erhält die Nummer <strong>{previewNumber(doc)}</strong> und kann danach{' '}
            <strong>nicht mehr geändert</strong> werden.
          </p>
          <p class="muted">
            {isInvoice
              ? 'Das PDF mit eingebetteter E-Rechnung wird erzeugt und gespeichert. Für spätere Korrekturen erstellen Sie eine Stornorechnung.'
              : 'Das PDF wird erzeugt und gespeichert.'}
          </p>
          {issueBlocker() && (
            <p class="notice notice-warn" role="alert">
              {issueBlocker()}
            </p>
          )}
        </ConfirmDialog>
      )}
      {open === 'delete' && (
        <ConfirmDialog title="Entwurf löschen" confirmLabel="Löschen" danger onConfirm={remove} onClose={() => setOpen(null)}>
          <p>Dieser Entwurf wird endgültig gelöscht.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
