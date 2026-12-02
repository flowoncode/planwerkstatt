import type { ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatDecimal, parseGermanNumber } from '../format';

interface FieldProps {
  /** Sichtbare Beschriftung. Ohne sie muss `ariaLabel` gesetzt sein (z. B. in Tabellen). */
  label?: string;
  ariaLabel?: string;
  hint?: string;
  class?: string;
}

function Field(props: FieldProps & { id: string; children: ComponentChildren }) {
  return (
    <div class={`field ${props.class ?? ''}`}>
      {props.label && (
        <label class="field-label" for={props.id}>
          {props.label}
        </label>
      )}
      {props.children}
      {props.hint && <span class="field-hint">{props.hint}</span>}
    </div>
  );
}

interface TextFieldProps extends FieldProps {
  value: string | undefined;
  onInput: (value: string) => void;
  type?: 'text' | 'email' | 'tel' | 'date' | 'search' | 'color';
  placeholder?: string;
  autoFocus?: boolean;
}

export function TextField(p: TextFieldProps) {
  const id = useId();
  return (
    <Field {...p} id={id}>
      <input
        id={id}
        // Preacts Typen unterscheiden die Attribute je Eingabetyp; für unsere Auswahl sind sie gleich.
        type={(p.type ?? 'text') as 'text'}
        value={p.value ?? ''}
        placeholder={p.placeholder}
        aria-label={p.label ? undefined : p.ariaLabel}
        autoFocus={p.autoFocus}
        onInput={(e) => p.onInput(e.currentTarget.value)}
      />
    </Field>
  );
}

interface TextAreaProps extends FieldProps {
  value: string | undefined;
  onInput: (value: string) => void;
  placeholder?: string;
  rows?: number;
}

/** Mehrzeiliges Textfeld, das mit dem Inhalt wächst. */
export function TextArea(p: TextAreaProps) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [p.value]);
  return (
    <Field {...p} id={id}>
      <textarea
        id={id}
        ref={ref}
        rows={p.rows ?? 2}
        value={p.value ?? ''}
        placeholder={p.placeholder}
        aria-label={p.label ? undefined : p.ariaLabel}
        onInput={(e) => p.onInput(e.currentTarget.value)}
      />
    </Field>
  );
}

interface NumberFieldProps extends FieldProps {
  value: number | undefined;
  /** `undefined` bedeutet: Feld geleert (nur mit `optional`). */
  onChange: (value: number | undefined) => void;
  /** Mindest- und Höchstzahl der Nachkommastellen in der Anzeige */
  minDecimals?: number;
  maxDecimals?: number;
  /** Leeres Feld ist erlaubt und ergibt `undefined` statt 0 */
  optional?: boolean;
  placeholder?: string;
  suffix?: string;
}

/**
 * Zahlenfeld mit deutschem Dezimalkomma. Solange das Feld den Fokus hat, bleibt der
 * getippte Text unverändert stehen; formatiert wird erst beim Verlassen.
 */
export function NumberField(p: NumberFieldProps) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const formatted = p.value === undefined ? '' : formatDecimal(p.value, p.minDecimals ?? 0, p.maxDecimals ?? 2);
  const invalid = text !== null && text.trim() !== '' && parseGermanNumber(text) === null;
  return (
    <Field {...p} id={id}>
      <span class="number-input">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={text ?? formatted}
          placeholder={p.placeholder}
          aria-label={p.label ? undefined : p.ariaLabel}
          aria-invalid={invalid}
          onFocus={(e) => {
            setText(formatted);
            e.currentTarget.select();
          }}
          onInput={(e) => {
            const raw = e.currentTarget.value;
            setText(raw);
            const parsed = parseGermanNumber(raw);
            if (parsed !== null) p.onChange(parsed);
            else if (!raw.trim()) p.onChange(p.optional ? undefined : 0);
          }}
          onBlur={() => setText(null)}
        />
        {p.suffix && <span class="suffix">{p.suffix}</span>}
      </span>
    </Field>
  );
}

interface SelectFieldProps<T extends string | number> extends FieldProps {
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
}

export function SelectField<T extends string | number>(p: SelectFieldProps<T>) {
  const id = useId();
  return (
    <Field {...p} id={id}>
      <select
        id={id}
        value={String(p.value)}
        aria-label={p.label ? undefined : p.ariaLabel}
        onChange={(e) => p.onChange(p.options[e.currentTarget.selectedIndex]![0])}
      >
        {p.options.map(([value, text]) => (
          <option key={value} value={String(value)}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Checkbox(p: { label: string; checked: boolean; onChange: (checked: boolean) => void; class?: string }) {
  return (
    <label class={`checkbox ${p.class ?? ''}`}>
      <input type="checkbox" checked={p.checked} onChange={(e) => p.onChange(e.currentTarget.checked)} />
      <span>{p.label}</span>
    </label>
  );
}
