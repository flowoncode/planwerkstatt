import { useEffect, useRef, useState } from 'preact/hooks';

interface MenuProps {
  label: string;
  primary?: boolean;
  items: ReadonlyArray<{ label: string; onSelect: () => void }>;
}

/** Schaltfläche mit kleiner Auswahlliste. */
export function Menu(p: MenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div class="menu" ref={ref}>
      <button type="button" class={`btn ${p.primary ? 'btn-primary' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {p.label} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div class="menu-list" role="menu">
          {p.items.map((item) => (
            <button
              type="button"
              role="menuitem"
              key={item.label}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
