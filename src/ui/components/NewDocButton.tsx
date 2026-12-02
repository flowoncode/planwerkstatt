import { createDoc, INVOICE_TYPE_LABEL } from '../../domain/actions';
import type { DocKind, InvoiceType } from '../../domain/types';
import { docPath, navigate } from '../router';
import { Menu } from './Menu';

export const NEW_INVOICE_TYPES: InvoiceType[] = ['rechnung', 'abschlag', 'schluss'];

interface NewDocButtonProps {
  kind: DocKind;
  label: string;
  customerId?: string;
  primary?: boolean;
}

/** Legt einen neuen Entwurf an und öffnet ihn; bei Rechnungen mit Auswahl der Rechnungsart. */
export function NewDocButton({ kind, label, customerId, primary }: NewDocButtonProps) {
  const create = (invoiceType?: InvoiceType) => navigate(docPath(createDoc(kind, { customerId, invoiceType }).id));
  if (kind === 'angebot') {
    return (
      <button type="button" class={`btn ${primary ? 'btn-primary' : ''}`} onClick={() => create()}>
        {label}
      </button>
    );
  }
  return <Menu label={label} primary={primary} items={NEW_INVOICE_TYPES.map((t) => ({ label: INVOICE_TYPE_LABEL[t], onSelect: () => create(t) }))} />;
}
