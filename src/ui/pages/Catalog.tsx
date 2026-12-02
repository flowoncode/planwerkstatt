import { deleteCatalogItem, newId, saveCatalogItem } from '../../domain/actions';
import type { CatalogItem } from '../../domain/types';
import { NumberField, SelectField, TextArea, TextField } from '../components/fields';
import { UNIT_OPTIONS, VAT_OPTIONS } from '../components/ItemsEditor';
import { useStore } from '../useStore';

/** Wiederverwendbare Leistungen. Änderungen werden sofort gespeichert. */
export function Catalog() {
  const catalog = useStore((s) => s.db.catalog);
  const settings = useStore((s) => s.db.settings);
  const showVat = settings.vatMode === 'standard';
  const patch = (item: CatalogItem, p: Partial<CatalogItem>) => saveCatalogItem({ ...item, ...p });
  const add = () => saveCatalogItem({ id: newId(), title: '', unit: 'HUR', unitPrice: 0, vatRate: settings.defaultVatRate });

  return (
    <div class="page">
      <header class="page-head">
        <h1>Leistungen</h1>
        <button type="button" class="btn btn-primary" onClick={add}>
          Neue Leistung
        </button>
      </header>
      <p class="muted">Häufig verwendete Leistungen. Im Beleg fügen Sie sie über „Aus Leistungen einfügen“ als Position ein.</p>
      {catalog.length === 0 && <p class="empty">Noch keine Leistungen.</p>}
      <div class={`catalog ${showVat ? 'catalog-vat' : ''}`}>
        {catalog.map((item) => (
          <div class="card catalog-item" key={item.id} role="group" aria-label={item.title || 'Neue Leistung'}>
            <TextField label="Bezeichnung" value={item.title} autoFocus={!item.title} onInput={(title) => patch(item, { title })} />
            <SelectField label="Einheit" value={item.unit} options={UNIT_OPTIONS} onChange={(unit) => patch(item, { unit })} />
            <NumberField label="Einzelpreis" suffix="€" minDecimals={2} maxDecimals={4} value={item.unitPrice} onChange={(v) => patch(item, { unitPrice: v ?? 0 })} />
            {showVat && <SelectField label="USt." value={item.vatRate} options={VAT_OPTIONS} onChange={(vatRate) => patch(item, { vatRate })} />}
            <button type="button" class="btn btn-quiet btn-icon" aria-label="Leistung löschen" title="Leistung löschen" onClick={() => deleteCatalogItem(item.id)}>
              ✕
            </button>
            <TextArea class="catalog-description" ariaLabel="Beschreibung" placeholder="Beschreibung (optional)" rows={1} value={item.description} onInput={(description) => patch(item, { description })} />
          </div>
        ))}
      </div>
    </div>
  );
}
