import { useState } from 'preact/hooks';
import type { Doc, DocKind } from '../../domain/types';
import { DocTable } from '../components/DocTable';
import { SelectField, TextField } from '../components/fields';
import { NewDocButton } from '../components/NewDocButton';
import { byDateDesc, displayStatus } from '../format';
import { useStore } from '../useStore';

const FILTERS: Record<DocKind, ReadonlyArray<readonly [string, string]>> = {
  rechnung: [
    ['', 'Alle'],
    ['entwurf', 'Entwurf'],
    ['ausgestellt', 'Offen'],
    ['ueberfaellig', 'Überfällig'],
    ['bezahlt', 'Bezahlt'],
    ['storniert', 'Storniert'],
  ],
  angebot: [
    ['', 'Alle'],
    ['entwurf', 'Entwurf'],
    ['versendet', 'Versendet'],
    ['angenommen', 'Angenommen'],
    ['abgelehnt', 'Abgelehnt'],
  ],
};

function matchesStatus(doc: Doc, filter: string): boolean {
  if (!filter) return true;
  // „Offen“ schließt überfällige Rechnungen ein.
  return displayStatus(doc).key === filter || doc.status === filter;
}

function matchesSearch(doc: Doc, query: string): boolean {
  const haystack = [doc.number, doc.customer.name, doc.subject, doc.project].join(' ').toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => haystack.includes(word));
}

export function DocList({ kind }: { kind: DocKind }) {
  const docs = useStore((s) => s.db.docs);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const isInvoice = kind === 'rechnung';
  const all = docs.filter((d) => d.kind === kind);
  const shown = all.filter((d) => matchesStatus(d, status) && matchesSearch(d, query)).sort(byDateDesc);

  return (
    <div class="page">
      <header class="page-head">
        <h1>{isInvoice ? 'Rechnungen' : 'Angebote'}</h1>
        <NewDocButton kind={kind} label={isInvoice ? 'Neue Rechnung' : 'Neues Angebot'} primary />
      </header>
      <div class="toolbar">
        <TextField type="search" ariaLabel="Suchen" placeholder="Suchen nach Nummer, Kunde, Betreff …" value={query} onInput={setQuery} class="grow" />
        <SelectField ariaLabel="Status" value={status} options={FILTERS[kind]} onChange={setStatus} />
      </div>
      {shown.length ? (
        <DocTable docs={shown} />
      ) : (
        <p class="empty">{all.length ? 'Keine Belege gefunden.' : isInvoice ? 'Noch keine Rechnungen.' : 'Noch keine Angebote.'}</p>
      )}
    </div>
  );
}
