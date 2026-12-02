import { isEditable } from '../../domain/actions';
import { useStore } from '../useStore';
import { DocEditor } from './DocEditor';
import { DocView } from './DocView';

/** Ein Beleg: Entwürfe im Editor, ausgestellte Belege in der Ansicht. */
export function DocPage({ id }: { id: string }) {
  const doc = useStore((s) => s.db.docs.find((d) => d.id === id));
  if (!doc) {
    return (
      <div class="page">
        <p class="empty">Dieser Beleg wurde nicht gefunden.</p>
        <a href="#/">Zur Übersicht</a>
      </div>
    );
  }
  return isEditable(doc) ? <DocEditor initial={doc} /> : <DocView doc={doc} />;
}
