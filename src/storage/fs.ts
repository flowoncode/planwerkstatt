/**
 * Zugriff auf einen echten Ordner über die File System Access API (Chrome, Edge).
 * In Safari und Firefox gibt es diese API nicht; dort arbeitet die App mit
 * Download und Datei-Auswahl (siehe download() und pickFile()).
 */
import { idbDelete, idbGet, idbSet } from './idb';

const HANDLE_KEY = 'dirHandle';

type PermissionMode = { mode: 'readwrite' };
interface DirHandle extends FileSystemDirectoryHandle {
  queryPermission(opts: PermissionMode): Promise<PermissionState>;
  requestPermission(opts: PermissionMode): Promise<PermissionState>;
}

export const hasFolderAccess = (): boolean =>
  typeof window !== 'undefined' && 'showDirectoryPicker' in window && window.isSecureContext;

/** Ordner wählen. Nur aus einem Klick heraus aufrufen. */
export async function pickFolder(): Promise<FileSystemDirectoryHandle> {
  const dir: DirHandle = await (window as any).showDirectoryPicker({
    id: 'rechnungs-app',
    mode: 'readwrite',
    startIn: 'documents',
  });
  await idbSet(HANDLE_KEY, dir);
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* nur ein Wunsch an den Browser */
  }
  return dir;
}

/** Gespeicherten Ordner beim Start wiederfinden, ohne einen Dialog auszulösen. */
export async function restoreFolder(): Promise<{ dir: FileSystemDirectoryHandle; granted: boolean } | null> {
  if (!hasFolderAccess()) return null;
  const dir = await idbGet<DirHandle>(HANDLE_KEY);
  if (!dir) return null;
  try {
    const state = await dir.queryPermission({ mode: 'readwrite' });
    return { dir, granted: state === 'granted' };
  } catch {
    return { dir, granted: false };
  }
}

/** Zugriff erneut anfordern. Nur aus einem Klick heraus aufrufen. */
export async function requestAccess(dir: FileSystemDirectoryHandle): Promise<boolean> {
  return (await (dir as DirHandle).requestPermission({ mode: 'readwrite' })) === 'granted';
}

export async function forgetFolder(): Promise<void> {
  await idbDelete(HANDLE_KEY);
}

async function resolveDir(
  root: FileSystemDirectoryHandle,
  parts: string[],
  create: boolean,
): Promise<FileSystemDirectoryHandle> {
  let dir = root;
  for (const p of parts) dir = await dir.getDirectoryHandle(p, { create });
  return dir;
}

/** Für Dateinamen ungeeignete Zeichen ersetzen. */
export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim() || 'Beleg';
}

/**
 * Datei vollständig und atomar schreiben: createWritable schreibt in eine
 * temporäre Datei und ersetzt das Ziel erst bei close().
 */
export async function writeFile(
  root: FileSystemDirectoryHandle,
  path: string,
  data: string | Uint8Array | Blob,
): Promise<number> {
  const parts = path.split('/');
  const name = parts.pop()!;
  const dir = await resolveDir(root, parts, true);
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  try {
    await w.write(data as FileSystemWriteChunkType);
    await w.close();
  } catch (e) {
    await w.abort().catch(() => {});
    throw e;
  }
  return (await fh.getFile()).lastModified;
}

/** Datei lesen; null, wenn sie nicht existiert. */
export async function readFile(root: FileSystemDirectoryHandle, path: string): Promise<File | null> {
  try {
    const parts = path.split('/');
    const name = parts.pop()!;
    const dir = await resolveDir(root, parts, false);
    return await (await dir.getFileHandle(name)).getFile();
  } catch (e) {
    if ((e as DOMException).name === 'NotFoundError') return null;
    throw e;
  }
}

export async function fileExists(root: FileSystemDirectoryHandle, path: string): Promise<boolean> {
  return (await readFile(root, path)) !== null;
}

/** Dateinamen eines Unterordners auflisten (leer, wenn es ihn nicht gibt). */
export async function listFiles(root: FileSystemDirectoryHandle, path: string): Promise<string[]> {
  try {
    const dir = await resolveDir(root, path.split('/').filter(Boolean), false);
    const names: string[] = [];
    for await (const [name, handle] of (dir as any).entries()) if (handle.kind === 'file') names.push(name);
    return names.sort();
  } catch {
    return [];
  }
}

export async function removeFile(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  const parts = path.split('/');
  const name = parts.pop()!;
  try {
    const dir = await resolveDir(root, parts, false);
    await dir.removeEntry(name);
  } catch {
    /* schon weg */
  }
}

/** Rückfall ohne Ordnerzugriff: Datei über den Browser herunterladen. */
export function download(data: string | Uint8Array | Blob, name: string, type = 'application/octet-stream'): void {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

/** Datei über den Browser-Dialog auswählen (funktioniert in jedem Browser). */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
