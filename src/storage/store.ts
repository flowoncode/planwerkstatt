/**
 * Zentraler Zustand der App und seine Speicherung.
 *
 * - Der gewählte Ordner ist die dauerhafte Wahrheit (daten.json plus PDF/XML).
 * - IndexedDB hält eine Arbeitskopie, damit die App auch ohne Ordner startet.
 * - Jede Änderung wird sofort in IndexedDB und gebündelt in den Ordner geschrieben.
 * - Mehrere Fenster oder Geräte: Jeder gespeicherte Stand trägt eine zufällige Kennung
 *   (writeId). Die App merkt sich, auf welchem Ordnerstand ihre Arbeitskopie aufbaut
 *   (baseId). Liegt im Ordner etwas anderes, als sie zuletzt gelesen oder geschrieben hat,
 *   wird nie überschrieben: Ohne eigene Änderungen übernimmt sie den Ordnerstand, mit
 *   eigenen Änderungen fragt sie nach. Ein Zähler allein reicht dafür nicht, weil zwei
 *   Fenster unabhängig voneinander dieselbe Zahl erreichen.
 * - Schreibvorgänge laufen über eine Web-Lock-Sperre.
 */
import { emptyDatabase, migrate } from '../domain/defaults';
import type { Database } from '../domain/types';
import * as fs from './fs';
import { idbGet, idbSet } from './idb';

const DATA_FILE = 'daten.json';
const BACKUP_DIR = 'Sicherungen';
const BACKUP_KEEP = 30;
const DB_KEY = 'database';
const BASE_KEY = 'folderBase';
const CHANNEL = 'rechnungs-app-daten';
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
/** Kennung des Stands, der zuletzt aus dem Ordner gelesen oder dorthin geschrieben wurde (null: unbekannt oder leerer Ordner) */
let baseId: string | null = null;
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;
// Nur in Tests (Node) von Belang: der Kanal soll den Prozess nicht offen halten.
(channel as { unref?: () => void } | null)?.unref?.();

/** Kennung eines Stands; Dateien aus älteren Versionen der App haben nur die Revisionsnummer. */
const idOf = (db: Database): string => db.writeId ?? `rev-${db.revision}`;
const hasContent = (db: Database): boolean => db.docs.length > 0 || db.customers.length > 0 || db.catalog.length > 0 || !!db.settings.company.name;

async function setBase(id: string | null): Promise<void> {
  baseId = id;
  try {
    await idbSet(BASE_KEY, id);
  } catch (e) {
    console.error('IndexedDB', e);
  }
}

/** Arbeitskopie im Browser ablegen; ein Fehler wird sichtbar, sobald es keinen Ordner als Rückhalt gibt. */
async function cache(db: Database): Promise<void> {
  try {
    await idbSet(DB_KEY, db);
  } catch (e) {
    console.error('IndexedDB', e);
    if (state.folder.status !== 'connected') {
      set({ save: { status: 'error', message: 'Die Änderungen konnten nicht im Browser gespeichert werden. Bitte „Daten sichern“ verwenden.' } });
    }
  }
}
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
  try {
    baseId = (await idbGet<string | null>(BASE_KEY)) ?? null;
  } catch {
    baseId = null;
  }
  set({ db });
  // Ohne Ordner ist der Browserspeicher der einzige Ort der Daten: um dauerhaften Speicher bitten.
  void navigator.storage?.persist?.().catch(() => false);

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

/**
 * Ordnerstand und Arbeitskopie zusammenführen (nach erteiltem Zugriff oder nach der Ordnerwahl).
 * Überschrieben wird nur, wenn sicher ist, dass dabei nichts verloren geht; sonst entscheidet der Mensch.
 */
async function attach(): Promise<void> {
  if (!dir) return;
  const onDisk = await readFolderDb();
  const local = state.db;
  const folder = { status: 'connected' as const, name: dir.name };
  if (!onDisk) {
    // Leerer Ordner: aktuellen Stand hineinschreiben.
    await setBase(null);
    set({ folder });
    scheduleWrite(0);
    return;
  }
  const diskId = idOf(onDisk);
  const localChanged = idOf(local) !== baseId;
  if (diskId === idOf(local)) {
    await setBase(diskId);
    set({ folder, save: { status: 'saved', at: onDisk.savedAt } });
  } else if (!localChanged || !hasContent(local)) {
    // Hier wurde seit dem letzten Abgleich nichts geändert (oder es gibt noch nichts): der Ordner gilt.
    await adopt(onDisk);
    set({ folder });
  } else if (diskId === baseId) {
    // Der Ordner ist unverändert, hier wurde weitergearbeitet (z. B. ohne Zugriff): nachschreiben.
    set({ folder });
    scheduleWrite(0);
  } else {
    // Beide Seiten haben sich verändert: nichts überschreiben, nachfragen.
    set({ folder, save: { status: 'conflict', message: 'Im Ordner liegt ein anderer Datenstand als in diesem Fenster.' } });
  }
}

/** Ordnerstand als neuen Arbeitsstand übernehmen. */
async function adopt(onDisk: Database): Promise<void> {
  await setBase(idOf(onDisk));
  await cache(onDisk);
  set({ db: onDisk, save: { status: 'saved', at: onDisk.savedAt }, unsavedExport: false });
}

/** Ordner wählen (Klick). Enthält er schon Daten, werden sie übernommen, sofern hier nichts Eigenes verloren ginge. */
export async function connectFolder(): Promise<void> {
  try {
    dir = await fs.pickFolder();
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return;
    throw e;
  }
  await attach();
}

/**
 * Hat ein anderes Fenster oder Gerät den Ordner weitergeschrieben? Ohne eigene offene Änderungen
 * wird der neue Stand übernommen, sonst meldet der nächste Schreibvorgang den Konflikt.
 */
export async function refreshFromFolder(): Promise<void> {
  if (!dir || state.folder.status !== 'connected' || state.save.status !== 'saved' || writeTimer) return;
  try {
    const onDisk = await readFolderDb();
    if (!onDisk || idOf(onDisk) === baseId) return;
    if (idOf(state.db) === baseId) await adopt(onDisk);
    else set({ save: { status: 'conflict', message: 'Die Daten im Ordner wurden von anderer Stelle geändert.' } });
  } catch (e) {
    set({ save: { status: 'error', message: errorText(e) } });
  }
}

/** Zugriff auf den bekannten Ordner erneuern (Klick). */
export async function unlockFolder(): Promise<void> {
  if (!dir) return;
  if (await fs.requestAccess(dir)) await attach();
}

export async function disconnectFolder(): Promise<void> {
  await fs.forgetFolder();
  dir = null;
  await setBase(null);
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
  next.writeId = crypto.randomUUID();
  next.savedAt = new Date().toISOString();
  set({ db: next, unsavedExport: true });
  void cache(next);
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
      if (onDisk && idOf(onDisk) !== baseId && idOf(onDisk) !== idOf(db)) {
        throw Object.assign(new Error('Die Daten im Ordner wurden von anderer Stelle geändert.'), { conflict: true });
      }
      // Erst sichern, was gleich ersetzt wird, dann schreiben.
      if (onDisk) await dailyBackup(onDisk);
      await fs.writeFile(dir!, DATA_FILE, JSON.stringify(db, null, 1));
      await setBase(idOf(db));
    });
    channel?.postMessage('written');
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

/**
 * Tagessicherung: Vor dem ersten Schreiben eines Tages wird der bisherige Ordnerstand unter dem
 * heutigen Datum abgelegt und an diesem Tag nicht mehr überschrieben. Die Sicherung vom Tag X ist
 * also der Stand vom Beginn dieses Tages. Ältere über BACKUP_KEEP hinaus werden gelöscht.
 */
async function dailyBackup(previous: Database): Promise<void> {
  if (!dir) return;
  try {
    const path = `${BACKUP_DIR}/daten-${new Date().toISOString().slice(0, 10)}.json`;
    if (await fs.fileExists(dir, path)) return;
    await fs.writeFile(dir, path, JSON.stringify(previous));
    const files = (await fs.listFiles(dir, BACKUP_DIR)).filter((f) => /^daten-\d{4}-\d{2}-\d{2}\.json$/.test(f));
    for (const old of files.slice(0, Math.max(0, files.length - BACKUP_KEEP))) {
      await fs.removeFile(dir, `${BACKUP_DIR}/${old}`);
    }
  } catch (e) {
    console.warn('Sicherung fehlgeschlagen', e);
  }
}

/** Legt einen Stand, der gleich ersetzt wird, als eigene Datei in „Sicherungen“ ab (oder lädt ihn herunter). */
async function keepCopy(db: Database, label: string): Promise<void> {
  if (!hasContent(db)) return;
  const name = `${label}-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.json`;
  try {
    if (dir && state.folder.status === 'connected') await fs.writeFile(dir, `${BACKUP_DIR}/${name}`, JSON.stringify(db));
    else fs.download(JSON.stringify(db), name, 'application/json');
  } catch (e) {
    console.warn('Sicherung fehlgeschlagen', e);
    fs.download(JSON.stringify(db), name, 'application/json');
  }
}

/**
 * Konflikt auflösen: 'folder' lädt den Ordnerstand, 'mine' überschreibt ihn mit dem eigenen.
 * Der jeweils verworfene Stand bleibt als Datei in „Sicherungen“ erhalten.
 */
export async function resolveConflict(keep: 'folder' | 'mine'): Promise<void> {
  if (!dir) return;
  const onDisk = await readFolderDb();
  if (keep === 'folder' && onDisk) {
    await keepCopy(state.db, 'verworfen-dieses-fenster');
    await adopt(onDisk);
    return;
  }
  // Eigenen Stand behalten: Ordnerstand sichern, Revision darüber heben und schreiben.
  if (onDisk) await keepCopy(onDisk, 'verworfen-ordner');
  const next = {
    ...state.db,
    revision: Math.max(state.db.revision, onDisk?.revision ?? 0) + 1,
    writeId: crypto.randomUUID(),
    savedAt: new Date().toISOString(),
  };
  await setBase(onDisk ? idOf(onDisk) : null);
  await cache(next);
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
  // Ordner unter dem Namen der Datei sind unkritisch; geprüft wird nur der Dateiname.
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
  await keepCopy(state.db, 'vor-dem-einspielen');
  imported.revision = Math.max(imported.revision, state.db.revision) + 1;
  imported.writeId = crypto.randomUUID();
  imported.savedAt = new Date().toISOString();
  await cache(imported);
  set({ db: imported, unsavedExport: false });
  if (state.folder.status === 'connected') scheduleWrite(0);
}

/**
 * Sperre für das Ausstellen: Immer nur ein Fenster vergibt gerade eine Nummer. Vorher werden offene
 * Änderungen geschrieben und der Ordnerstand abgeglichen, damit keine Nummer doppelt entsteht.
 */
export async function withIssueLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    await flush();
    await refreshFromFolder();
    if (state.save.status === 'conflict') {
      throw new Error('Im Ordner liegt ein anderer Datenstand. Bitte zuerst entscheiden, welcher Stand gilt.');
    }
    const result = await fn();
    await flush();
    return result;
  };
  if (navigator.locks) return navigator.locks.request('rechnungs-app-issue', run);
  return run();
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
    else void refreshFromFolder();
  });
  window.addEventListener('focus', () => void refreshFromFolder());
  channel?.addEventListener('message', () => void refreshFromFolder());
}
