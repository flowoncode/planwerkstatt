import { connectFolder, exportDatabase, retrySave, unlockFolder } from '../../storage/store';
import { timeOfDay } from '../format';
import { guarded } from '../toast';
import { useStore } from '../useStore';

/** Dauerhafte Anzeige in der Seitenleiste: Wo liegen die Daten, sind sie gespeichert? */
export function StorageStatus() {
  const folder = useStore((s) => s.folder);
  const save = useStore((s) => s.save);
  const unsavedExport = useStore((s) => s.unsavedExport);

  if (folder.status === 'unsupported') {
    return (
      <div class="storage">
        <button type="button" class="btn btn-small" onClick={exportDatabase}>
          {unsavedExport && <span class="dot dot-warn" aria-hidden="true" />}
          Daten sichern
        </button>
        <p class={unsavedExport ? 'storage-warn' : ''}>{unsavedExport ? 'Ungesicherte Änderungen' : 'Alles gesichert'}</p>
        <p>Automatisches Speichern in einen Ordner gibt es nur in Chrome oder Edge.</p>
      </div>
    );
  }
  if (folder.status === 'none') {
    return (
      <div class="storage">
        <p class="storage-warn">
          <span class="dot dot-warn" aria-hidden="true" />
          Ordner nicht verbunden
        </p>
        {save.status === 'error' && <p class="storage-error">{save.message}</p>}
        <button type="button" class="btn btn-small" onClick={() => guarded(connectFolder)}>
          Ordner wählen
        </button>
      </div>
    );
  }
  if (folder.status === 'locked') {
    return (
      <div class="storage">
        <p class="storage-warn">
          <span class="dot dot-warn" aria-hidden="true" />
          Kein Zugriff auf „{folder.name}“
        </p>
        <button type="button" class="btn btn-small" onClick={() => guarded(unlockFolder)}>
          Zugriff erneuern
        </button>
      </div>
    );
  }
  if (save.status === 'error') {
    return (
      <div class="storage" role="alert">
        <p class="storage-error">
          <span class="dot dot-danger" aria-hidden="true" />
          Speichern fehlgeschlagen
        </p>
        <p>{save.message}</p>
        <button type="button" class="btn btn-small" onClick={retrySave}>
          Erneut versuchen
        </button>
      </div>
    );
  }
  if (save.status === 'conflict') {
    return (
      <div class="storage">
        <p class="storage-warn">Unterschiedliche Datenstände</p>
      </div>
    );
  }
  const busy = save.status === 'pending' || save.status === 'saving';
  return (
    <div class="storage" role="status">
      <p>
        <span class={`dot ${busy ? 'dot-busy' : 'dot-ok'}`} aria-hidden="true" />
        {busy ? 'Speichert…' : `Gespeichert in „${folder.name}“${save.at ? ` · ${timeOfDay(save.at)}` : ''}`}
      </p>
    </div>
  );
}
