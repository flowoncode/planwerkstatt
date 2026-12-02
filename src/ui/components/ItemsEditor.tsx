import { useState } from 'preact/hooks';
import { emptyItem, newId, saveCatalogItem } from '../../domain/actions';
import { calcTotals, formatMoney, toCents } from '../../domain/calc';
import { UNITS, type CatalogItem, type Doc, type LineItem, type UnitCode } from '../../domain/types';
import { VAT_RATES } from '../format';
import { showToast } from '../toast';
import { useStore } from '../useStore';
import { Dialog } from './Dialog';
import { Checkbox, NumberField, SelectField, TextArea, TextField } from './fields';

export const UNIT_OPTIONS = Object.entries(UNITS) as Array<[UnitCode, string]>;
export const VAT_OPTIONS = VAT_RATES.map((r) => [r, `${r} %`] as const);

const isBlank = (item: LineItem): boolean => !item.title.trim() && !item.description?.trim() && item.unitPrice === 0;

interface ItemsEditorProps {
  doc: Doc;
  onChange: (items: LineItem[]) => void;
}

/** Positionen eines Entwurfs bearbeiten. */
export function ItemsEditor({ doc, onChange }: ItemsEditorProps) {
  const settings = useStore((s) => s.db.settings);
  const [picking, setPicking] = useState(false);
  const { items } = doc;
  const showVat = doc.vatMode === 'standard';
  const isOffer = doc.kind === 'angebot';
  const lineNet = new Map(
    [...calcTotals(doc).lines, ...calcTotals(doc).optionalLines].map((l) => [l.item.id, l.net]),
  );

  const patch = (id: string, p: Partial<LineItem>) => onChange(items.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const remove = (id: string) => onChange(items.filter((i) => i.id !== id));
  function move(index: number, by: number): void {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item!);
    onChange(next);
  }
  function insertFromCatalog(c: CatalogItem): void {
    const item: LineItem = { id: newId(), title: c.title, description: c.description, quantity: 1, unit: c.unit, unitPrice: c.unitPrice, vatRate: c.vatRate };
    const last = items[items.length - 1];
    onChange(last && isBlank(last) ? [...items.slice(0, -1), item] : [...items, item]);
  }
  function saveAsCatalogItem(i: LineItem): void {
    saveCatalogItem({ id: newId(), title: i.title, description: i.description, unit: i.unit, unitPrice: i.unitPrice, vatRate: i.vatRate });
    showToast(`„${i.title}“ wurde als Leistung gespeichert.`);
  }

  return (
    <div class={`items ${showVat ? 'items-vat' : ''}`}>
      <div class="item-head" aria-hidden="true">
        <span>Pos.</span>
        <span>Bezeichnung</span>
        <span class="num">Menge</span>
        <span>Einheit</span>
        <span class="num">Einzelpreis €</span>
        <span class="num">Rabatt %</span>
        {showVat && <span>USt.</span>}
        <span class="num">Netto</span>
      </div>
      {items.map((item, index) => (
        <div class={`item ${item.optional ? 'item-optional' : ''}`} key={item.id} role="group" aria-label={`Position ${index + 1}`}>
          <div class="item-row">
            <span class="item-pos">{index + 1}</span>
            <TextField ariaLabel="Bezeichnung" placeholder="Bezeichnung" value={item.title} onInput={(title) => patch(item.id, { title })} />
            <NumberField ariaLabel="Menge" maxDecimals={4} value={item.quantity} onChange={(q) => patch(item.id, { quantity: q ?? 0 })} />
            <SelectField ariaLabel="Einheit" value={item.unit} options={UNIT_OPTIONS} onChange={(unit) => patch(item.id, { unit })} />
            <NumberField ariaLabel="Einzelpreis" minDecimals={2} maxDecimals={4} value={item.unitPrice} onChange={(p) => patch(item.id, { unitPrice: p ?? 0 })} />
            <NumberField
              ariaLabel="Rabatt in Prozent"
              optional
              placeholder="–"
              value={item.discountPercent || undefined}
              onChange={(discountPercent) => patch(item.id, { discountPercent })}
            />
            {showVat && <SelectField ariaLabel="Umsatzsteuersatz" value={item.vatRate} options={VAT_OPTIONS} onChange={(vatRate) => patch(item.id, { vatRate })} />}
            <output class="item-sum num">{formatMoney(lineNet.get(item.id) ?? 0)}</output>
          </div>
          <div class="item-more">
            <TextArea ariaLabel="Beschreibung" placeholder="Beschreibung (optional)" rows={1} value={item.description} onInput={(description) => patch(item.id, { description })} />
            <div class="item-tools">
              {isOffer && <Checkbox label="optional" checked={!!item.optional} onChange={(optional) => patch(item.id, { optional })} />}
              <button type="button" class="btn btn-quiet btn-small" disabled={!item.title.trim()} onClick={() => saveAsCatalogItem(item)}>
                Als Leistung speichern
              </button>
              <button type="button" class="btn btn-quiet btn-icon" aria-label="Nach oben" title="Nach oben" disabled={index === 0} onClick={() => move(index, -1)}>
                ↑
              </button>
              <button
                type="button"
                class="btn btn-quiet btn-icon"
                aria-label="Nach unten"
                title="Nach unten"
                disabled={index === items.length - 1}
                onClick={() => move(index, 1)}
              >
                ↓
              </button>
              <button type="button" class="btn btn-quiet btn-icon" aria-label="Position löschen" title="Position löschen" onClick={() => remove(item.id)}>
                ✕
              </button>
            </div>
          </div>
        </div>
      ))}
      <div class="actions actions-start">
        <button type="button" class="btn" onClick={() => onChange([...items, emptyItem(settings)])}>
          + Position
        </button>
        <button type="button" class="btn" onClick={() => setPicking(true)}>
          Aus Leistungen einfügen
        </button>
      </div>
      {picking && (
        <CatalogPicker
          onClose={() => setPicking(false)}
          onPick={(c) => {
            insertFromCatalog(c);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}

function CatalogPicker({ onPick, onClose }: { onPick: (item: CatalogItem) => void; onClose: () => void }) {
  const catalog = useStore((s) => s.db.catalog);
  return (
    <Dialog title="Leistung einfügen" onClose={onClose}>
      {catalog.length === 0 ? (
        <p class="empty">
          Noch keine Leistungen gespeichert. Legen Sie welche unter „Leistungen“ an oder speichern Sie eine Position mit „Als Leistung speichern“.
        </p>
      ) : (
        <ul class="pick-list">
          {catalog.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c)}>
                <strong>{c.title || 'Ohne Bezeichnung'}</strong>
                <span class="muted">
                  {formatMoney(toCents(c.unitPrice))} / {UNITS[c.unit]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
