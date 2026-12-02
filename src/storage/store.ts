/**
 * Zentraler Zustand der App und seine Speicherung.
 *
 * - Der gewählte Ordner ist die dauerhafte Wahrheit (daten.json plus PDF/XML).
 * - IndexedDB hält eine Arbeitskopie, damit die App auch ohne Ordner startet.
 * - Jede Änderung wird sofort in IndexedDB und gebündelt in den Ordner geschrieben.
 * - Mehrere Fenster: Schreibvorgänge laufen über eine Web-Lock-Sperre, vor dem
 *   Schreiben wird geprüft, ob die Datei im Ordner inzwischen neuer ist.
 */
import { emptyDatabase, migrate } from '../domain/defaults';
import type { Database } from '../domain/types';
import * as fs from './fs';
import { idbGet, idbSet } from './idb';

const DATA_FILE = 'daten.json';
const BACKUP_DIR = 'Sicherungen';
const BACKUP_KEEP = 30;
const DB_KEY = 'database';
const WRITE_DELAY_MS = 800;

export type FolderStatus =
  | 'unsupported' // Browser kann keine Ordner (Safari, Firefox)
  | 'none' // noch kein Ordner gewählt
  | 'locked' // Ordner bekannt, Zugriff muss per Klick erneuert werden
  | 'connected';

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error' | 'conflict';

export interface AppState {
  ready: boolean;
  db: Database;
  folder: { status: FolderStatus; name?: string };
  save: { status: SaveStatus; at?: string; message?: string };
  /** Ohne Ordner: gibt es Änderungen seit dem letzten manuellen Export? */
  unsavedExport: boolean;
}

type Listener = () => void;

let state: AppState = {
  ready: false,
  db: emptyDatabase(),
  folder: { status: 'none' },
  save: { status: 'saved' },
  unsavedExport: false,
};
const listeners = new Set<Listener>();
let dir: FileSystemDirectoryHandle | null = null;
/** Revision, die zuletzt aus dem Ordner gelesen oder dorthin geschrieben wurde */
let folderRevision = -1;
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let writing: Promise<void> = Promise.resolve();

export const getState = (): AppState => state;

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function set(patch: Partial<AppState>): void {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}

function errorText(e: unknown): string {
  const err = e as DOMException;
  if (err?.name === 'NotAllowedError') return 'Der Zugriff auf den Ordner wurde entzogen.';
  if (err?.name === 'NotFoundError') return 'Der Ordner oder die Datei wurde nicht gefunden.';
  return err?.message || String(e);
}

async function readFolderDb(): Promise<Database | null> {
  if (!dir) return null;
  const file = await fs.readFile(dir, DATA_FILE);
  if (!file) return null;
  const text = await file.text();
  // Eine leere oder kaputte Datei ist ein Fehler, niemals "keine Daten".
  if (!text.trim()) throw new Error(`${DATA_FILE} im Ordner ist leer. Bitte eine Sicherung aus „${BACKUP_DIR}“ wiederherstellen.`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${DATA_FILE} im Ordner ist beschädigt. Bitte eine Sicherung aus „${BACKUP_DIR}“ wiederherstellen.`);
  }
  return migrate(parsed);
}

/** App starten: Arbeitskopie laden, Ordner wiederfinden, Stände abgleichen. */
export async function init(): Promise<void> {
  let db = emptyDatabase();
  try {
    const cached = await idbGet<Database>(DB_KEY);
    if (cached) db = migrate(cached);
  } catch (e) {
    console.error('Arbeitskopie nicht lesbar', e);
  }
  set({ db });

  if (!fs.hasFolderAccess()) {
    set({ ready: true, folder: { status: 'unsupported' } });
    return;
  }
  try {
    const restored = await fs.restoreFolder();
    if (!restored) {
      set({ ready: true, folder: { status: 'none' } });
      return;
    }
    dir = restored.dir;
    if (!restored.granted) {
      set({ ready: true, folder: { status: 'locked', name: dir.name } });
      return;
    }
    await attach();
  } catch (e) {
    set({ folder: { status: dir ? 'locked' : 'none', name: dir?.name }, save: { status: 'error', message: errorText(e) } });
  }
  set({ ready: true });
}

/** Nach erteiltem Zugriff: Ordnerstand und Arbeitskopie zusammenführen. */
async function attach(): Promise<void> {
  if (!dir) return;
  const onDisk = await readFolderDb();
  const local = state.db;
  if (onDisk && onDisk.revision >= local.revision) {
    // Ordner ist gleich alt oder neuer: Ordner gewinnt.
    folderRevision = onDisk.revision;
    await idbSet(DB_KEY, onDisk);
    set({ db: onDisk, folder: { status: 'connected', name: dir.name }, save: { status: 'saved', at: onDisk.savedAt } });
  } else if (onDisk && local.revision > onDisk.revision) {
    // Arbeitskopie ist neuer (z. B. Ordner war zeitweise nicht erreichbar): nachschreiben.
    folderRevision = onDisk.revision;
    set({ folder: { status: 'connected', name: dir.name } });
    scheduleWrite(0);
  } else {
    // Leerer Ordner: aktuellen Stand hineinschreiben.
    folderRevision = -1;
    set({ folder: { status: 'connected', name: dir.name } });
    scheduleWrite(0);
  }
}

/** Ordner wählen (Klick). Enthält er schon Daten, werden diese übernommen, wenn sie neuer sind. */
export async function connectFolder(): Promise<void> {
  try {
    dir = await fs.pickFolder();
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return;
    throw e;
  }
  const onDisk = await readFolderDb();
  const localEmpty = state.db.docs.length === 0 && state.db.customers.length === 0;
  if (onDisk && (localEmpty || onDisk.revision >= state.db.revision)) {
    folderRevision = onDisk.revision;
    await idbSet(DB_KEY, onDisk);
    set({ db: onDisk, folder: { status: 'connected', name: dir.name }, save: { status: 'saved', at: onDisk.savedAt } });
    return;
  }
  if (onDisk) {
    // Beide Seiten haben Daten und die Arbeitskopie ist neuer: der Mensch entscheidet.
    folderRevision = onDisk.revision;
    set({
      folder: { status: 'connected', name: dir.name },
      save: { status: 'conflict', message: 'Im Ordner liegt ein anderer, älterer Datenstand.' },
    });
    return;
  }
  folderRevision = -1;
  set({ folder: { status: 'connected', name: dir.name } });
  scheduleWrite(0);
}

/** Zugriff auf den bekannten Ordner erneuern (Klick). */
export async function unlockFolder(): Promise<void> {
  if (!dir) return;
  if (await fs.requestAccess(dir)) await attach();
}

export async function disconnectFolder(): Promise<void> {
  await fs.forgetFolder();
  dir = null;
  folderRevision = -1;
  set({ folder: { status: fs.hasFolderAccess() ? 'none' : 'unsupported' }, save: { status: 'saved' } });
}

/**
 * Datenbestand ändern. Der Mutator bekommt eine Kopie und verändert sie direkt.
 * Rückgabe: der neue Datenbestand.
 */
export function update(mutator: (db: Database) => void): Database {
  const next = structuredClone(state.db);
  mutator(next);
  next.revision = state.db.revision + 1;
  next.savedAt = new Date().toISOString();
  set({ db: next, unsavedExport: true });
  void idbSet(DB_KEY, next).catch((e) => console.error('IndexedDB', e));
  if (state.folder.status === 'connected' && state.save.status !== 'conflict') {
    set({ save: { ...state.save, status: 'pending' } });
    scheduleWrite(WRITE_DELAY_MS);
  }
  return next;
}

function scheduleWrite(delay: number): void {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = null;
    writing = writing.then(writeNow);
  }, delay);
}

/** Ausstehende Schreibvorgänge sofort ausführen (z. B. vor dem Schließen). */
export async function flush(): Promise<void> {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
    writing = writing.then(writeNow);
  }
  await writing;
}

async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  if (navigator.locks) return navigator.locks.request('rechnungs-app-write', fn);
  return fn();
}

async function writeNow(): Promise<void> {
  if (!dir || state.folder.status !== 'connected') return;
  const db = state.db;
  set({ save: { status: 'saving', at: state.save.at } });
  try {
    await withLock(async () => {
      // Hat ein anderes Fenster oder Gerät die Datei inzwischen weitergeschrieben?
      const onDisk = await readFolderDb();
      if (onDisk && onDisk.revision > folderRevision && onDisk.revision !== db.revision) {
        throw Object.assign(new Error('Die Daten im Ordner wurden von anderer Stelle geändert.'), { conflict: true });
      }
      await fs.writeFile(dir!, DATA_FILE, JSON.stringify(db, null, 1));
      folderRevision = db.revision;
      await dailyBackup(db);
    });
    // Wurde währenddessen weiter geändert, bleibt der Status "pending" (neuer Timer läuft).
    if (state.db.revision === db.revision) set({ save: { status: 'saved', at: db.savedAt }, unsavedExport: false });
  } catch (e) {
    if ((e as { conflict?: boolean }).conflict) {
      set({ save: { status: 'conflict', message: (e as Error).message } });
    } else if ((e as DOMException).name === 'NotAllowedError') {
      set({ folder: { status: 'locked', name: dir?.name }, save: { status: 'error', message: errorText(e) } });
    } else {
      set({ save: { status: 'error', message: errorText(e) } });
    }
  }
}

/** Einmal täglich eine datierte Sicherung ablegen, ältere über BACKUP_KEEP hinaus löschen. */
async function dailyBackup(db: Database): Promise<void> {
  if (!dir) return;
  try {
    const name = `daten-${db.savedAt.slice(0, 10)}.json`;
    await fs.writeFile(dir, `${BACKUP_DIR}/${name}`, JSON.stringify(db));
    const files = (await fs.listFiles(dir, BACKUP_DIR)).filter((f) => /^daten-\d{4}-\d{2}-\d{2}\.json$/.test(f));
    for (const old of files.slice(0, Math.max(0, files.length - BACKUP_KEEP))) {
      await fs.removeFile(dir, `${BACKUP_DIR}/${old}`);
    }
  } catch (e) {
    console.warn('Sicherung fehlgeschlagen', e);
  }
}

/** Konflikt auflösen: 'folder' lädt den Ordnerstand, 'mine' überschreibt ihn mit dem eigenen. */
export async function resolveConflict(keep: 'folder' | 'mine'): Promise<void> {
  if (!dir) return;
  const onDisk = await readFolderDb();
  if (keep === 'folder' && onDisk) {
    folderRevision = onDisk.revision;
    await idbSet(DB_KEY, onDisk);
    set({ db: onDisk, save: { status: 'saved', at: onDisk.savedAt } });
    return;
  }
  // Eigenen Stand behalten: Revision über den Ordnerstand heben und schreiben.
  const next = { ...state.db, revision: Math.max(state.db.revision, onDisk?.revision ?? 0) + 1, savedAt: new Date().toISOString() };
  folderRevision = onDisk?.revision ?? -1;
  await idbSet(DB_KEY, next);
  set({ db: next, save: { status: 'pending' } });
  scheduleWrite(0);
}

/** Erneut versuchen nach einem Schreibfehler. */
export function retrySave(): void {
  if (state.folder.status === 'connected') scheduleWrite(0);
}

/**
 * Belegdatei (PDF, XML) ablegen. Mit Ordner: unter dem angegebenen Pfad.
 * Ausgestellte Belege werden nie stillschweigend überschrieben; existiert die
 * Datei schon, bekommt die neue Fassung ein Suffix. Ohne Ordner: Download.
 * Rückgabe: tatsächlicher Pfad im Ordner, oder null bei Download.
 */
export async function saveDocumentFile(
  path: string,
  data: Uint8Array | string,
  opts: { overwrite?: boolean; mime?: string } = {},
): Promise<string | null> {
  if (!dir || state.folder.status !== 'connected') {
    fs.download(data, path.split('/').pop()!, opts.mime);
    return null;
  }
  let target = path;
  if (!opts.overwrite) {
    const dot = path.lastIndexOf('.');
    for (let i = 2; await fs.fileExists(dir, target); i++) target = `${path.slice(0, dot)} (${i})${path.slice(dot)}`;
  }
  await withLock(() => fs.writeFile(dir!, target, data));
  return target;
}

/** Abgelegte Belegdatei wieder lesen (nur mit Ordner). */
export async function readDocumentFile(path: string): Promise<File | null> {
  if (!dir || state.folder.status !== 'connected') return null;
  return fs.readFile(dir, path);
}

/** Gesamten Datenbestand als Datei herunterladen (Sicherung bzw. Betrieb ohne Ordner). */
export function exportDatabase(): void {
  const db = state.db;
  fs.download(JSON.stringify(db, null, 1), `rechnungs-app-daten-${db.savedAt.slice(0, 10)}.json`, 'application/json');
  set({ unsavedExport: false });
}

/** Datenbestand aus einer Datei laden und den aktuellen ersetzen. */
export async function importDatabase(file: File): Promise<void> {
  const imported = migrate(JSON.parse(await file.text()));
  imported.revision = Math.max(imported.revision, state.db.revision) + 1;
  imported.savedAt = new Date().toISOString();
  await idbSet(DB_KEY, imported);
  set({ db: imported, unsavedExport: false });
  if (state.folder.status === 'connected') scheduleWrite(0);
}

if (typeof window !== 'undefined') {
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
}
