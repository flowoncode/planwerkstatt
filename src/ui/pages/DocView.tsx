import { useState } from 'preact/hooks';
import { createStorno, deleteDoc, docTitle, documentPath, duplicateDoc, offerToInvoice, renderPdf, setStatus } from '../../domain/actions';
import { formatDate, formatMoney, formatNumber, calcTotals, today } from '../../domain/calc';
import { UNITS, type Doc, type DocStatus } from '../../domain/types';
import { download } from '../../storage/fs';
import { readDocumentFile } from '../../storage/store';
import { ConfirmDialog } from '../components/Dialog';
import { TextField } from '../components/fields';
import { Menu } from '../components/Menu';
import { PdfPreview } from '../components/PdfPreview';
import { StatusBadge } from '../components/StatusBadge';
import { Totals } from '../components/Totals';
import { COUNTRIES, formatDecimal, STATUS_LABEL } from '../format';
import { docPath, navigate } from '../router';
import { guarded } from '../toast';
import { useStore } from '../useStore';
import { listPath } from './DocEditor';

const OFFER_STATES: DocStatus[] = ['versendet', 'angenommen', 'abgelehnt'];

/** Das abgelegte PDF lesen; fehlt es (kein Ordner, Datei verschoben), wird es neu erzeugt. */
async function loadPdf(doc: Doc): Promise<Blob | Uint8Array> {
  const stored = doc.files?.pdf ? await readDocumentFile(doc.files.pdf) : null;
  return stored ?? (await renderPdf(doc)).pdf;
}

const fileName = (doc: Doc, ext: 'pdf' | 'xml'): string => documentPath(doc, ext).split('/').pop()!;

function openDraft(doc: Doc | null): void {
  if (doc) navigate(docPath(doc.id));
}

/** Ansicht eines ausgestellten Belegs (unveränderlich) mit seinen Aktionen. */
export function DocView({ doc }: { doc: Doc }) {
  const [open, setOpen] = useState<null | 'paid' | 'delete'>(null);
  const [paidAt, setPaidAt] = useState(today);
  const profile = useStore((s) => s.db.settings.profile);
  const source = useStore((s) => s.db.docs.find((d) => d.id === doc.sourceDocId));
  const isInvoice = doc.kind === 'rechnung';
  const title = docTitle(doc);
  const c = doc.customer;
  const lineNet = new Map([...calcTotals(doc).lines, ...calcTotals(doc).optionalLines].map((l) => [l.item.id, l.net]));

  async function downloadXml(): Promise<void> {
    const stored = doc.files?.xml ? await readDocumentFile(doc.files.xml) : null;
    const xml = stored ?? (await renderPdf(doc)).xml;
    if (xml) download(xml, fileName(doc, 'xml'), 'application/xml');
  }

  return (
    <div class="page page-view">
      <header class="page-head sticky">
        <div>
          <a class="back" href={`#${listPath(doc)}`}>
            ← {isInvoice ? 'Rechnungen' : 'Angebote'}
          </a>
          <h1>
            {title} {doc.number} <StatusBadge doc={doc} />
          </h1>
        </div>
        <div class="actions">
          {!isInvoice && (
            <button type="button" class="btn btn-quiet-danger" onClick={() => setOpen('delete')}>
              Löschen
            </button>
          )}
          <button type="button" class="btn" onClick={() => openDraft(duplicateDoc(doc.id))}>
            Duplizieren
          </button>
          {isInvoice && doc.invoiceType !== 'storno' && doc.status !== 'storniert' && (
            <button type="button" class="btn" onClick={() => openDraft(createStorno(doc.id))}>
              Stornorechnung erstellen
            </button>
          )}
          {isInvoice && (doc.files?.xml || profile === 'xrechnung') && (
            <button type="button" class="btn" onClick={() => guarded(downloadXml, 'Die E-Rechnung konnte nicht erstellt werden: ')}>
              XML herunterladen
            </button>
          )}
          <button
            type="button"
            class="btn"
            onClick={() => guarded(async () => download(await loadPdf(doc), fileName(doc, 'pdf'), 'application/pdf'), 'Das PDF konnte nicht erstellt werden: ')}
          >
            PDF herunterladen
          </button>
          {!isInvoice && (
            <Menu
              label="In Rechnung umwandeln"
              primary
              items={[
                { label: 'Rechnung', onSelect: () => openDraft(offerToInvoice(doc.id, 'rechnung')) },
                { label: 'Abschlagsrechnung', onSelect: () => openDraft(offerToInvoice(doc.id, 'abschlag')) },
              ]}
            />
          )}
          {doc.status === 'ausgestellt' && doc.invoiceType !== 'storno' && (
            <button type="button" class="btn btn-primary" onClick={() => setOpen('paid')}>
              Als bezahlt markieren
            </button>
          )}
          {doc.status === 'bezahlt' && (
            <button type="button" class="btn" onClick={() => setStatus(doc.id, 'ausgestellt')}>
              Zahlung zurücknehmen
            </button>
          )}
        </div>
      </header>

      <div class="view-grid">
        <div class="view-summary">
          {!isInvoice && (
            <div class="segmented" role="group" aria-label="Status des Angebots">
              {OFFER_STATES.map((s) => (
                <button type="button" key={s} class="btn" aria-pressed={doc.status === s} onClick={() => setStatus(doc.id, s)}>
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          )}
          <section class="card">
            <dl class="facts">
              <dt>Kunde</dt>
              <dd>
                <a href={`#/kunden/${doc.customerId}`}>{c.name}</a>
                <br />
                {[c.addition, c.street, `${c.zip} ${c.city}`, c.country !== 'DE' ? (COUNTRIES[c.country] ?? c.country) : ''].filter(Boolean).join(', ')}
              </dd>
              <dt>{isInvoice ? 'Rechnungsdatum' : 'Angebotsdatum'}</dt>
              <dd>{formatDate(doc.date)}</dd>
              {doc.dueDate && (
                <>
                  <dt>{isInvoice ? 'Fällig am' : 'Gültig bis'}</dt>
                  <dd>{formatDate(doc.dueDate)}</dd>
                </>
              )}
              {doc.serviceFrom && (
                <>
                  <dt>{doc.serviceTo ? 'Leistungszeitraum' : 'Leistungsdatum'}</dt>
                  <dd>
                    {formatDate(doc.serviceFrom)}
                    {doc.serviceTo && ` – ${formatDate(doc.serviceTo)}`}
                  </dd>
                </>
              )}
              {doc.paidAt && (
                <>
                  <dt>Bezahlt am</dt>
                  <dd>{formatDate(doc.paidAt)}</dd>
                </>
              )}
              {doc.subject && (
                <>
                  <dt>Betreff</dt>
                  <dd>{doc.subject}</dd>
                </>
              )}
              {doc.project && (
                <>
                  <dt>Bauvorhaben</dt>
                  <dd>{doc.project}</dd>
                </>
              )}
              {doc.orderReference && (
                <>
                  <dt>Auftragsnummer</dt>
                  <dd>{doc.orderReference}</dd>
                </>
              )}
              {doc.precedingNumber && (
                <>
                  <dt>Storniert</dt>
                  <dd>
                    Rechnung {source ? <a href={`#${docPath(source.id)}`}>{doc.precedingNumber}</a> : doc.precedingNumber} vom {formatDate(doc.precedingDate)}
                  </dd>
                </>
              )}
              {source && !doc.precedingNumber && (
                <>
                  <dt>Entstanden aus</dt>
                  <dd>
                    <a href={`#${docPath(source.id)}`}>
                      {docTitle(source)} {source.number}
                    </a>
                  </dd>
                </>
              )}
              {doc.files?.pdf && (
                <>
                  <dt>Abgelegt unter</dt>
                  <dd class="break">{doc.files.pdf}</dd>
                </>
              )}
            </dl>
          </section>

          <section class="card">
            <table class="table">
              <thead>
                <tr>
                  <th>Position</th>
                  <th class="num">Menge</th>
                  <th class="num">Einzelpreis</th>
                  <th class="num">Netto</th>
                </tr>
              </thead>
              <tbody>
                {doc.items.map((item) => (
                  <tr key={item.id} class={item.optional ? 'muted' : ''}>
                    <td>
                      {item.title}
                      {item.optional && <span class="tag">optional</span>}
                      {item.description && <div class="muted small pre-line">{item.description}</div>}
                    </td>
                    <td class="num nowrap">
                      {formatNumber(item.quantity)} {UNITS[item.unit]}
                    </td>
                    <td class="num nowrap">
                      {formatDecimal(item.unitPrice, 2, 4)} €
                      {item.discountPercent ? <div class="muted small">−{formatNumber(item.discountPercent, 2)} %</div> : null}
                    </td>
                    <td class="num nowrap">{formatMoney(lineNet.get(item.id) ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div class="summary">
              <span />
              <Totals doc={doc} />
            </div>
          </section>
        </div>

        <PdfPreview load={() => loadPdf(doc)} reloadKey={doc.id} fileName={fileName(doc, 'pdf')} />
      </div>

      {open === 'paid' && (
        <ConfirmDialog
          title="Zahlung erfassen"
          confirmLabel="Als bezahlt markieren"
          onClose={() => setOpen(null)}
          onConfirm={() => {
            setStatus(doc.id, 'bezahlt', paidAt || today());
            setOpen(null);
          }}
        >
          <TextField label="Zahlungseingang am" type="date" value={paidAt} onInput={setPaidAt} />
        </ConfirmDialog>
      )}
      {open === 'delete' && (
        <ConfirmDialog
          title="Angebot löschen"
          confirmLabel="Löschen"
          danger
          onClose={() => setOpen(null)}
          onConfirm={() => {
            deleteDoc(doc.id);
            navigate(listPath(doc));
          }}
        >
          <p>Das Angebot {doc.number} wird aus der App gelöscht. Die abgelegte PDF-Datei bleibt im Ordner erhalten.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
