/**
 * Installation als App (PWA) direkt aus der Oberfläche.
 *
 * Chrome und Edge melden mit dem Ereignis `beforeinstallprompt`, dass die Seite
 * installierbar ist; damit lässt sich der Installationsdialog per Knopf öffnen.
 * Wo das Ereignis nicht kommt (Safari, Firefox, oder Chrome hat es noch nicht
 * gesendet), zeigt die App stattdessen eine kurze Anleitung.
 */
import { useEffect, useState } from 'preact/hooks';
import { Dialog } from './components/Dialog';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** installed: läuft bereits als App · ready: Installation per Knopf möglich · manual: nur über das Browsermenü */
export type InstallState = 'installed' | 'ready' | 'manual';

let promptEvent: InstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const notify = (): void => listeners.forEach((fn) => fn());

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function installState(): InstallState {
  if (installedNow || isStandalone()) return 'installed';
  return promptEvent ? 'ready' : 'manual';
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Den browsereigenen Hinweis unterdrücken; die App bietet ihren eigenen Knopf an.
    e.preventDefault();
    promptEvent = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = null;
    installedNow = true;
    notify();
  });
}

/** Öffnet den Installationsdialog des Browsers. Nur aus einem Klick heraus aufrufen. */
async function promptInstall(): Promise<void> {
  const event = promptEvent;
  if (!event) return;
  await event.prompt();
  const { outcome } = await event.userChoice;
  // Das Ereignis lässt sich nur einmal verwenden; bei Ablehnung bleibt die Anleitung.
  promptEvent = null;
  if (outcome === 'accepted') installedNow = true;
  notify();
}

function useInstallState(): InstallState {
  const [state, setState] = useState(installState);
  useEffect(() => {
    const update = (): void => setState(installState());
    update();
    listeners.add(update);
    return () => void listeners.delete(update);
  }, []);
  return state;
}

const isSafari = (): boolean => /^((?!chrome|chromium|android|edg).)*safari/i.test(navigator.userAgent);
const isEdge = (): boolean => /edg\//i.test(navigator.userAgent);
const isChromium = (): boolean => 'showDirectoryPicker' in window;

function InstallHelp({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      title="App installieren"
      onClose={onClose}
      footer={
        <button type="button" class="btn btn-primary" onClick={onClose}>
          Verstanden
        </button>
      }
    >
      {isSafari() ? (
        <>
          <p>In Safari:</p>
          <ol class="help-steps">
            <li>
              Oben in der Menüleiste auf <strong>Ablage</strong> klicken.
            </li>
            <li>
              <strong>„Zum Dock hinzufügen …“</strong> wählen und bestätigen.
            </li>
          </ol>
          <p class="notice notice-warn">
            Safari kann nicht automatisch in einen Ordner speichern. Für das automatische Ablegen Ihrer Rechnungen öffnen Sie diese Seite
            bitte in Google Chrome und installieren Sie die App dort.
          </p>
        </>
      ) : isChromium() ? (
        <>
          <p>{isEdge() ? 'In Microsoft Edge:' : 'In Google Chrome:'}</p>
          <ol class="help-steps">
            <li>
              Ganz rechts in der Adressleiste auf das kleine Symbol <strong>„App installieren“</strong> klicken (ein Bildschirm mit Pfeil).
            </li>
            <li>
              Im Fenster, das erscheint, auf <strong>„Installieren“</strong> klicken.
            </li>
          </ol>
          <p class="muted">
            Fehlt das Symbol, öffnen Sie das Menü mit den drei Punkten oben rechts und wählen{' '}
            {isEdge() ? (
              <>
                <strong>Apps</strong> und dann <strong>„Diese Website als App installieren“</strong>.
              </>
            ) : (
              <>
                <strong>„Streamen, speichern und teilen“</strong> und dann <strong>„Seite als App installieren …“</strong>.
              </>
            )}
          </p>
          <p class="muted">Danach finden Sie „Rechnungen“ als eigenes Programm im Dock bzw. im Programme-Ordner.</p>
        </>
      ) : (
        <p>
          Dieser Browser kann die App nicht installieren. Bitte öffnen Sie diese Seite in <strong>Google Chrome</strong> oder{' '}
          <strong>Microsoft Edge</strong> und installieren Sie die App dort.
        </p>
      )}
    </Dialog>
  );
}

/**
 * Knopf „App installieren“. Öffnet den Installationsdialog des Browsers oder,
 * wenn das nicht möglich ist, die Anleitung. Unsichtbar, sobald die App installiert ist.
 * variant 'card' ist der ausführliche Hinweis für die Ersteinrichtung, 'compact' der für die Seitenleiste.
 */
export function InstallButton({ variant }: { variant: 'card' | 'compact' }) {
  const state = useInstallState();
  const [help, setHelp] = useState(false);
  if (state === 'installed') return null;

  const start = (): void => {
    if (state === 'ready') void promptInstall();
    else setHelp(true);
  };

  return (
    <>
      {variant === 'card' ? (
        <div class="notice install-card">
          <div>
            <strong>Als App installieren</strong>
            <p class="muted">Dann liegt „Rechnungen“ als eigenes Programm im Dock und startet auch ohne Internet.</p>
          </div>
          <button type="button" class="btn btn-primary" onClick={start}>
            App installieren
          </button>
        </div>
      ) : (
        <div class="update-notice">
          <button type="button" class="btn btn-small" onClick={start}>
            App installieren
          </button>
        </div>
      )}
      {help && <InstallHelp onClose={() => setHelp(false)} />}
    </>
  );
}
