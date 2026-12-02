import type { Doc } from '../../domain/types';
import { displayStatus } from '../format';

export function StatusBadge({ doc }: { doc: Doc }) {
  const { label, tone } = displayStatus(doc);
  return <span class={`badge badge-${tone}`}>{label}</span>;
}
