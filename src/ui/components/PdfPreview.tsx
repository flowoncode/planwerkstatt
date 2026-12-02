import { useEffect, useState } from 'preact/hooks';
import { errorMessage } from '../toast';

interface PdfPreviewProps {
  /** Liefert das PDF; wird bei jeder Änderung von `reloadKey` neu aufgerufen. */
  load: () => Promise<Blob | Uint8Array>;
  reloadKey: string;
  fileName: string;
}

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; url: string };

/** Zeigt ein PDF in der App an (Blob-URL im iframe), mit Download-Link als Rückfall. */
export function PdfPreview({ load, reloadKey, fileName }: PdfPreviewProps) {
  const [state, setState] = useState<State>({ status: 'loading' });
  useEffect(() => {
    let cancelled = false;
    let url = '';
    setState({ status: 'loading' });
    load().then(
      (data) => {
        if (cancelled) return;
        const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: 'application/pdf' });
        url = URL.createObjectURL(blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' }));
        setState({ status: 'ready', url });
      },
      (e) => {
        if (!cancelled) setState({ status: 'error', message: errorMessage(e) });
      },
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [reloadKey]);

  if (state.status === 'loading') return <div class="pdf-preview pdf-placeholder">PDF wird erstellt…</div>;
  if (state.status === 'error') {
    return (
      <div class="pdf-preview pdf-placeholder" role="alert">
        <strong>Das PDF konnte nicht erstellt werden.</strong>
        <span class="pre-line">{state.message}</span>
      </div>
    );
  }
  return (
    <div class="pdf-preview">
      <iframe src={state.url} title={`Vorschau ${fileName}`} />
      <a class="pdf-download" href={state.url} download={fileName}>
        PDF herunterladen
      </a>
    </div>
  );
}
