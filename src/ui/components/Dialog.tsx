import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
  /** Schaltflächen am unteren Rand */
  footer?: ComponentChildren;
  size?: 'normal' | 'wide' | 'full';
  /** Lässt sich nicht mit Esc schließen (Entscheidung erforderlich) */
  mandatory?: boolean;
}

/** Modaler Dialog auf Basis des <dialog>-Elements. Wird gerendert, solange er offen sein soll. */
export function Dialog(p: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      class={`dialog dialog-${p.size ?? 'normal'}`}
      aria-label={p.title}
      onCancel={(e) => {
        e.preventDefault();
        if (!p.mandatory) p.onClose();
      }}
    >
      <header class="dialog-head">
        <h2>{p.title}</h2>
        {!p.mandatory && (
          <button type="button" class="btn btn-quiet" aria-label="Schließen" onClick={p.onClose}>
            ✕
          </button>
        )}
      </header>
      <div class="dialog-body">{p.children}</div>
      {p.footer && <footer class="dialog-foot">{p.footer}</footer>}
    </dialog>
  );
}

interface ConfirmProps {
  title: string;
  children: ComponentChildren;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog(p: ConfirmProps) {
  return (
    <Dialog
      title={p.title}
      onClose={p.onClose}
      footer={
        <>
          <button type="button" class="btn" onClick={p.onClose} disabled={p.busy}>
            Abbrechen
          </button>
          <button type="button" class={`btn ${p.danger ? 'btn-danger' : 'btn-primary'}`} onClick={p.onConfirm} disabled={p.busy}>
            {p.busy ? 'Bitte warten…' : p.confirmLabel}
          </button>
        </>
      }
    >
      {p.children}
    </Dialog>
  );
}
