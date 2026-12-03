/**
 * Einfache Zugangsabfrage per E-Mail-Adresse, einmalig je Installation.
 *
 * Das ist eine Hürde gegen zufällige Besucher der Adresse, kein Zugriffsschutz:
 * Die App hat keinen Server, die Prüfung läuft im Browser. Schützenswerte Daten
 * liegen nicht unter der Adresse, sondern im Datenordner der Anwenderin.
 * Die erlaubten Adressen werden beim Build als SHA-256-Werte eingetragen
 * (ZUGANG_EMAILS, siehe vite.config.ts). Ohne Einträge gibt es keine Abfrage.
 */
import { Logo } from './components/Logo';
import { useState } from 'preact/hooks';

declare const __ACCESS_HASHES__: string[];

const KEY = 'rechnungs-app-zugang';
const hashes: string[] = typeof __ACCESS_HASHES__ === 'undefined' ? [] : __ACCESS_HASHES__;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function isUnlocked(): boolean {
  if (hashes.length === 0) return true;
  try {
    return hashes.includes(localStorage.getItem(KEY) ?? '');
  } catch {
    return false;
  }
}

async function unlock(email: string): Promise<boolean> {
  const hash = await sha256(email.trim().toLowerCase());
  if (!hashes.includes(hash)) return false;
  try {
    localStorage.setItem(KEY, hash);
  } catch {
    /* ohne Speicher gilt die Freigabe nur für diese Sitzung */
  }
  return true;
}

export function AccessGate({ onUnlocked }: { onUnlocked: () => void }) {
  const [email, setEmail] = useState('');
  const [failed, setFailed] = useState(false);

  async function submit(e: Event): Promise<void> {
    e.preventDefault();
    if (await unlock(email)) onUnlocked();
    else setFailed(true);
  }

  return (
    <div class="onboarding">
      <form class="onboarding-card" onSubmit={submit}>
        <p class="brand">
          <Logo />
        </p>
        <h1>Anmelden</h1>
        <p class="muted">Bitte geben Sie Ihre E-Mail-Adresse ein. Das ist nur einmal auf diesem Gerät nötig.</p>
        <div class="field">
          <label class="field-label" for="zugang-email">
            E-Mail-Adresse
          </label>
          <input
            id="zugang-email"
            type="email"
            required
            autoFocus
            autocomplete="email"
            value={email}
            aria-invalid={failed}
            aria-describedby={failed ? 'zugang-fehler' : undefined}
            onInput={(e) => {
              setEmail(e.currentTarget.value);
              setFailed(false);
            }}
          />
          {failed && (
            <span id="zugang-fehler" class="field-hint field-error" role="alert">
              Diese Adresse ist für diese App nicht freigeschaltet.
            </span>
          )}
        </div>
        <div class="actions">
          <button type="submit" class="btn btn-primary">
            Weiter
          </button>
        </div>
      </form>
    </div>
  );
}
