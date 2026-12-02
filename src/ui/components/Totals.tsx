import { calcTotals, formatMoney, formatNumber } from '../../domain/calc';
import type { Doc } from '../../domain/types';

function Row(p: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div class={`totals-row ${p.strong ? 'strong' : ''} ${p.muted ? 'muted' : ''}`}>
      <dt>{p.label}</dt>
      <dd>{p.value}</dd>
    </div>
  );
}

/** Summenblock eines Belegs, direkt aus calcTotals. */
export function Totals({ doc }: { doc: Doc }) {
  const t = calcTotals(doc);
  const isInvoice = doc.kind === 'rechnung';
  const optional = t.optionalLines.reduce((s, l) => s + l.net, 0);
  return (
    <dl class="totals" aria-label="Summen">
      {t.allowanceTotal !== 0 && (
        <>
          <Row label="Summe Positionen" value={formatMoney(t.lineTotal)} />
          <Row label={`Rabatt ${formatNumber(doc.discountPercent ?? 0, 2)} %`} value={formatMoney(-t.allowanceTotal)} />
        </>
      )}
      <Row label="Nettobetrag" value={formatMoney(t.net)} />
      {doc.vatMode === 'standard' &&
        t.groups.map((g) => <Row key={g.rate} label={`Umsatzsteuer ${formatNumber(g.rate, 2)} % auf ${formatMoney(g.basis)}`} value={formatMoney(g.tax)} />)}
      {doc.vatMode === 'kleinunternehmer' && <Row muted label="Keine Umsatzsteuer (§ 19 UStG)" value="" />}
      {doc.vatMode === 'reverse-charge' && <Row muted label="Steuerschuldnerschaft des Leistungsempfängers" value="" />}
      <Row strong={!t.prepaid} label="Gesamtbetrag" value={formatMoney(t.gross)} />
      {t.prepaid !== 0 && (
        <>
          <Row label="Abzüglich erhaltener Abschlagszahlungen" value={formatMoney(-t.prepaid)} />
          <Row strong label="Zahlbetrag" value={formatMoney(t.due)} />
        </>
      )}
      {isInvoice && t.skonto !== 0 && (
        <Row
          muted
          label={`Bei Zahlung innerhalb von ${doc.skontoDays ?? 0} Tagen (${formatNumber(doc.skontoPercent ?? 0, 2)} % Skonto)`}
          value={formatMoney(t.due - t.skonto)}
        />
      )}
      {optional !== 0 && <Row muted label="Optionale Positionen (netto, nicht enthalten)" value={formatMoney(optional)} />}
    </dl>
  );
}
