import { docTitle } from '../../domain/actions';
import { calcTotals, formatDate, formatMoney } from '../../domain/calc';
import type { Doc } from '../../domain/types';
import { docPath, navigate } from '../router';
import { StatusBadge } from './StatusBadge';

interface DocTableProps {
  docs: Doc[];
  /** Belegart als eigene Spalte zeigen (gemischte Listen) */
  showKind?: boolean;
}

/** Belegliste; ein Klick auf die Zeile öffnet den Beleg. */
export function DocTable({ docs, showKind }: DocTableProps) {
  return (
    <div class="table-wrap">
      <table class="table table-rows">
        <thead>
          <tr>
            <th>Nummer</th>
            {showKind && <th>Art</th>}
            <th>Datum</th>
            <th>Kunde</th>
            <th>Betreff</th>
            <th class="num">Betrag (brutto)</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {docs.map((doc) => (
            <tr key={doc.id} onClick={() => navigate(docPath(doc.id))}>
              <td class="nowrap">
                <a href={`#${docPath(doc.id)}`} onClick={(e) => e.stopPropagation()}>
                  {doc.number || 'Entwurf'}
                </a>
              </td>
              {showKind && <td class="nowrap">{docTitle(doc)}</td>}
              <td class="nowrap">{formatDate(doc.date)}</td>
              <td>{doc.customer.name || <span class="muted">–</span>}</td>
              <td>
                {doc.subject || <span class="muted">–</span>}
                {!showKind && doc.kind === 'rechnung' && doc.invoiceType !== 'rechnung' && <span class="tag">{docTitle(doc)}</span>}
              </td>
              <td class="num nowrap">{formatMoney(calcTotals(doc).gross)}</td>
              <td>
                <StatusBadge doc={doc} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
