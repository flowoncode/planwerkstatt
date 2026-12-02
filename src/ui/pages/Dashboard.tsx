import { isOverdue } from '../../domain/actions';
import { calcTotals, formatMoney, today } from '../../domain/calc';
import type { Cents, Doc } from '../../domain/types';
import { DocTable } from '../components/DocTable';
import { NewDocButton } from '../components/NewDocButton';
import { byDateDesc, revenueNet } from '../format';
import { useStore } from '../useStore';

const sum = (docs: Doc[], value: (d: Doc) => Cents): Cents => docs.reduce((s, d) => s + value(d), 0);

function Tile(p: { label: string; value: string; detail?: string; href?: string; tone?: 'danger' }) {
  const body = (
    <>
      <span class="tile-label">{p.label}</span>
      <strong class="tile-value">{p.value}</strong>
      {p.detail && <span class="tile-detail">{p.detail}</span>}
    </>
  );
  const cls = `tile ${p.tone ? `tile-${p.tone}` : ''}`;
  return p.href ? (
    <a class={cls} href={p.href}>
      {body}
    </a>
  ) : (
    <div class={cls}>{body}</div>
  );
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function Dashboard() {
  const docs = useStore((s) => s.db.docs);
  const invoices = docs.filter((d) => d.kind === 'rechnung');
  const open = invoices.filter((d) => d.status === 'ausgestellt');
  const overdue = open.filter(isOverdue);
  const drafts = docs.filter((d) => d.status === 'entwurf');
  const openOffers = docs.filter((d) => d.kind === 'angebot' && d.status === 'versendet');
  const year = today().slice(0, 4);
  const month = today().slice(0, 7);
  const due = (d: Doc) => calcTotals(d).due;
  const recent = [...docs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byDateDesc(a, b)).slice(0, 8);

  return (
    <div class="page">
      <header class="page-head">
        <h1>Übersicht</h1>
        <div class="actions">
          <NewDocButton kind="angebot" label="Neues Angebot" />
          <NewDocButton kind="rechnung" label="Neue Rechnung" primary />
        </div>
      </header>

      <div class="tiles">
        <Tile label="Offene Rechnungen" value={formatMoney(sum(open, due))} detail={count(open.length, 'Rechnung', 'Rechnungen')} href="#/rechnungen" />
        <Tile
          label="Überfällig"
          value={formatMoney(sum(overdue, due))}
          detail={count(overdue.length, 'Rechnung', 'Rechnungen')}
          href="#/rechnungen"
          tone={overdue.length ? 'danger' : undefined}
        />
        <Tile
          label={`Umsatz ${year} (netto)`}
          value={formatMoney(sum(invoices.filter((d) => d.date.startsWith(year)), revenueNet))}
          detail={`Diesen Monat: ${formatMoney(sum(invoices.filter((d) => d.date.startsWith(month)), revenueNet))}`}
        />
        <Tile
          label="Offene Angebote"
          value={formatMoney(sum(openOffers, (d) => calcTotals(d).gross))}
          detail={count(openOffers.length, 'Angebot', 'Angebote')}
          href="#/angebote"
        />
        <Tile label="Entwürfe" value={String(drafts.length)} detail="noch nicht ausgestellt" />
      </div>

      <section>
        <h2>Zuletzt bearbeitet</h2>
        {recent.length ? (
          <DocTable docs={recent} showKind />
        ) : (
          <p class="empty">Noch keine Belege. Legen Sie oben rechts Ihr erstes Angebot oder Ihre erste Rechnung an.</p>
        )}
      </section>
    </div>
  );
}
