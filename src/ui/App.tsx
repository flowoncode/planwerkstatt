import { useEffect, useState } from 'preact/hooks';
import { connectFolder, resolveConflict, unlockFolder } from '../storage/store';
import { AccessGate, isUnlocked } from './access';
import { Dialog } from './components/Dialog';
import { Logo } from './components/Logo';
import { StorageStatus } from './components/StorageStatus';
import { Catalog } from './pages/Catalog';
import { CustomerPage, Customers } from './pages/Customers';
import { Dashboard } from './pages/Dashboard';
import { DocList } from './pages/DocList';
import { DocPage } from './pages/DocPage';
import { Onboarding } from './pages/Onboarding';
import { SettingsPage } from './pages/Settings';
import { InstallButton } from './install';
import { navigate, useRoute } from './router';
import { applyUpdate, subscribeUpdate, updateAvailable } from './serviceWorker';
import { dismissToast, getToasts, guarded, subscribeToasts } from './toast';
import { useStore } from './useStore';

const NAV = [
  ['', 'Übersicht'],
  ['rechnungen', 'Rechnungen'],
  ['angebote', 'Angebote'],
  ['kunden', 'Kunden'],
  ['leistungen', 'Leistungen'],
  ['einstellungen', 'Einstellungen'],
] as const;

export function App() {
  const ready = useStore((s) => s.ready);
  const hasCompany = useStore((s) => !!s.db.settings.company.name);
  const [onboarding, setOnboarding] = useState<boolean | null>(null);
  const [unlocked, setUnlocked] = useState(isUnlocked);
  useEffect(() => {
    if (ready && onboarding === null) setOnboarding(!hasCompany);
    // Wurde beim Einrichten ein Ordner mit vorhandenen Daten gewählt, ist die Einrichtung erledigt.
    if (onboarding && hasCompany) finishOnboarding();
  }, [ready, hasCompany, onboarding]);

  function finishOnboarding(): void {
    setOnboarding(false);
    navigate('/');
  }

  if (!unlocked) return <AccessGate onUnlocked={() => setUnlocked(true)} />;
  if (!ready || onboarding === null) return <div class="loading">Rechnungen wird geladen…</div>;
  return (
    <>
      {onboarding ? (
        <>
          <Onboarding onDone={finishOnboarding} />
          {/* Während der Einrichtung gibt es keine Seitenleiste; der Update-Hinweis erscheint dann unten rechts. */}
          <div class="update-floating">
            <UpdateNotice />
          </div>
        </>
      ) : (
        <Shell />
      )}
      <ConflictDialog />
      <Toasts />
    </>
  );
}

function Shell() {
  const route = useRoute();
  const section = route[0] ?? '';
  // Ein geöffneter Beleg gehört in der Navigation zu seiner Liste.
  const docKind = useStore((s) => (section === 'beleg' ? s.db.docs.find((d) => d.id === route[1])?.kind : undefined));
  const active = section === 'beleg' ? (docKind === 'angebot' ? 'angebote' : 'rechnungen') : section;
  return (
    <div class="shell">
      <nav class="sidebar" aria-label="Hauptnavigation">
        <a class="brand" href="#/" aria-label="Zur Übersicht">
          <Logo />
          <span class="brand-sub">Angebote &amp; Rechnungen</span>
        </a>
        <ul>
          {NAV.map(([path, label]) => (
            <li key={path}>
              <a href={`#/${path}`} aria-current={active === path ? 'page' : undefined}>
                {label}
              </a>
            </li>
          ))}
        </ul>
        <InstallButton variant="compact" />
        <UpdateNotice />
        <StorageStatus />
      </nav>
      <main class="main">
        <FolderBanner />
        <Page route={route} />
      </main>
    </div>
  );
}

/** Deutlicher Hinweis oben auf jeder Seite, solange nicht in den Datenordner gespeichert wird. */
function FolderBanner() {
  const folder = useStore((s) => s.folder);
  if (folder.status === 'connected') return null;
  if (folder.status === 'unsupported') {
    return (
      <div class="banner" role="status">
        <span>
          <strong>Dieser Browser speichert nur im Browser, nicht in einem Ordner.</strong> Bitte regelmäßig „Daten sichern“ verwenden oder die
          App in Google Chrome öffnen.
        </span>
      </div>
    );
  }
  const locked = folder.status === 'locked';
  return (
    <div class="banner" role="alert">
      <span>
        <strong>Ihre Daten werden gerade nicht im Datenordner gespeichert.</strong>{' '}
        {locked
          ? `Der Zugriff auf „${folder.name ?? ''}“ muss nach dem Start einmal bestätigt werden.`
          : 'Es ist noch kein Datenordner gewählt. Bis dahin liegen die Daten nur im Browser.'}
      </span>
      <button type="button" class="btn btn-primary" onClick={() => guarded(locked ? unlockFolder : connectFolder)}>
        {locked ? 'Zugriff erneuern' : 'Ordner wählen'}
      </button>
    </div>
  );
}

function Page({ route }: { route: string[] }) {
  const [section, id] = route;
  switch (section) {
    case undefined:
      return <Dashboard />;
    case 'rechnungen':
      return <DocList key="rechnung" kind="rechnung" />;
    case 'angebote':
      return <DocList key="angebot" kind="angebot" />;
    case 'beleg':
      return <DocPage key={id} id={id ?? ''} />;
    case 'kunden':
      return id ? <CustomerPage key={id} id={id} /> : <Customers />;
    case 'leistungen':
      return <Catalog />;
    case 'einstellungen':
      return <SettingsPage />;
    default:
      return (
        <div class="page">
          <p class="empty">Diese Seite gibt es nicht.</p>
          <a href="#/">Zur Übersicht</a>
        </div>
      );
  }
}

function useExternal<T>(subscribe: (fn: () => void) => () => void, get: () => T): T {
  const [value, setValue] = useState(get);
  useEffect(() => {
    setValue(get);
    return subscribe(() => setValue(get));
  }, []);
  return value;
}

function UpdateNotice() {
  const available = useExternal(subscribeUpdate, updateAvailable);
  if (!available) return null;
  return (
    <div class="update-notice" role="status">
      <span>Neue Version verfügbar</span>
      <button type="button" class="btn btn-small" onClick={applyUpdate}>
        Neu laden
      </button>
    </div>
  );
}

function ConflictDialog() {
  const save = useStore((s) => s.save);
  const folder = useStore((s) => s.folder.name);
  if (save.status !== 'conflict') return null;
  return (
    <Dialog
      title="Unterschiedliche Datenstände"
      mandatory
      onClose={() => {}}
      footer={
        <>
          <button type="button" class="btn" onClick={() => guarded(() => resolveConflict('folder'))}>
            Stand aus dem Ordner laden
          </button>
          <button type="button" class="btn btn-primary" onClick={() => guarded(() => resolveConflict('mine'))}>
            Meinen Stand behalten
          </button>
        </>
      }
    >
      <p>{save.message}</p>
      <p>
        Die Daten im Ordner {folder ? `„${folder}“ ` : ''}passen nicht zu dem Stand, der hier in der App geöffnet ist – zum Beispiel,
        weil in einem anderen Fenster oder auf einem anderen Gerät weitergearbeitet wurde.
      </p>
      <p class="muted">
        „Stand aus dem Ordner laden“ verwirft die Änderungen in diesem Fenster. „Meinen Stand behalten“ überschreibt die Daten im Ordner.
      </p>
    </Dialog>
  );
}

function Toasts() {
  const toasts = useExternal(subscribeToasts, getToasts);
  return (
    <div class="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} class={`toast toast-${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
          <span class="pre-line">{t.text}</span>
          <button type="button" class="btn btn-quiet" aria-label="Meldung schließen" onClick={() => dismissToast(t.id)}>
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
