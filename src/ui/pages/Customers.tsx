import { useState } from 'preact/hooks';
import { deleteCustomer, emptyCustomer, saveCustomer } from '../../domain/actions';
import type { Customer } from '../../domain/types';
import { CustomerForm } from '../components/CustomerForm';
import { ConfirmDialog } from '../components/Dialog';
import { DocTable } from '../components/DocTable';
import { Checkbox, TextField } from '../components/fields';
import { NewDocButton } from '../components/NewDocButton';
import { byDateDesc } from '../format';
import { navigate } from '../router';
import { showToast } from '../toast';
import { useStore } from '../useStore';

const NEW = 'neu';

export function Customers() {
  const customers = useStore((s) => s.db.customers);
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const hasArchived = customers.some((c) => c.archived);
  const shown = customers
    .filter((c) => showArchived || !c.archived)
    .filter((c) => [c.name, c.addition, c.city, c.number].join(' ').toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));

  return (
    <div class="page">
      <header class="page-head">
        <h1>Kunden</h1>
        <a class="btn btn-primary" href={`#/kunden/${NEW}`}>
          Neuer Kunde
        </a>
      </header>
      <div class="toolbar">
        <TextField type="search" ariaLabel="Kunden suchen" placeholder="Suchen nach Name, Ort, Kundennummer …" value={query} onInput={setQuery} class="grow" />
        {hasArchived && <Checkbox label="Archivierte anzeigen" checked={showArchived} onChange={setShowArchived} />}
      </div>
      {shown.length ? (
        <div class="table-wrap">
          <table class="table table-rows">
            <thead>
              <tr>
                <th>Name</th>
                <th>Ort</th>
                <th>Kundennummer</th>
                <th>E-Mail</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} onClick={() => navigate(`/kunden/${c.id}`)}>
                  <td>
                    <a href={`#/kunden/${c.id}`} onClick={(e) => e.stopPropagation()}>
                      {c.name || 'Ohne Namen'}
                    </a>
                    {c.archived && <span class="tag">archiviert</span>}
                  </td>
                  <td>{[c.zip, c.city].filter(Boolean).join(' ')}</td>
                  <td>{c.number}</td>
                  <td>{c.email}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p class="empty">{customers.length ? 'Keine Kunden gefunden.' : 'Noch keine Kunden.'}</p>
      )}
    </div>
  );
}

/** Kunde anlegen oder bearbeiten, mit den Belegen des Kunden. */
export function CustomerPage({ id }: { id: string }) {
  const stored = useStore((s) => s.db.customers.find((c) => c.id === id));
  const docs = useStore((s) => s.db.docs);
  const [customer, setCustomer] = useState<Customer>(() => stored ?? emptyCustomer());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isNew = id === NEW;

  if (!stored && !isNew) {
    return (
      <div class="page">
        <p class="empty">Dieser Kunde wurde nicht gefunden.</p>
        <a href="#/kunden">Zu den Kunden</a>
      </div>
    );
  }
  const customerDocs = docs.filter((d) => d.customerId === customer.id).sort(byDateDesc);
  const dirty = JSON.stringify(customer) !== JSON.stringify(stored);

  function save(): void {
    saveCustomer(customer);
    showToast('Kunde gespeichert.');
    if (isNew) navigate(`/kunden/${customer.id}`);
  }

  return (
    <div class="page">
      <header class="page-head sticky">
        <div>
          <a class="back" href="#/kunden">
            ← Kunden
          </a>
          <h1>
            {isNew ? 'Neuer Kunde' : stored?.name} {stored?.archived && <span class="badge badge-muted">Archiviert</span>}
          </h1>
        </div>
        <div class="actions">
          {stored && !stored.archived && (
            <button type="button" class="btn btn-quiet-danger" onClick={() => setConfirmDelete(true)}>
              {customerDocs.length ? 'Archivieren' : 'Löschen'}
            </button>
          )}
          {stored?.archived && (
            <button type="button" class="btn" onClick={() => saveCustomer({ ...stored, archived: false })}>
              Wiederherstellen
            </button>
          )}
          {stored && !stored.archived && (
            <>
              <NewDocButton kind="angebot" label="Neues Angebot" customerId={stored.id} />
              <NewDocButton kind="rechnung" label="Neue Rechnung" customerId={stored.id} />
            </>
          )}
          <button type="button" class="btn btn-primary" disabled={!dirty || !customer.name.trim()} onClick={save}>
            Speichern
          </button>
        </div>
      </header>

      <section class="card">
        <CustomerForm customer={customer} onChange={setCustomer} />
      </section>

      {!isNew && (
        <section>
          <h2>Belege</h2>
          {customerDocs.length ? <DocTable docs={customerDocs} showKind /> : <p class="empty">Noch keine Belege für diesen Kunden.</p>}
        </section>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={customerDocs.length ? 'Kunde archivieren' : 'Kunde löschen'}
          confirmLabel={customerDocs.length ? 'Archivieren' : 'Löschen'}
          danger={!customerDocs.length}
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => {
            deleteCustomer(customer.id);
            navigate('/kunden');
          }}
        >
          {customerDocs.length ? (
            <p>Für diesen Kunden gibt es Belege. Er wird deshalb nicht gelöscht, sondern archiviert und in Listen ausgeblendet.</p>
          ) : (
            <p>Der Kunde „{stored?.name}“ wird endgültig gelöscht.</p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
