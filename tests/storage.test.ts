/**
 * Speicherung gegen den echten Code von storage/store.ts und domain/actions.ts.
 * Ersetzt sind nur die Browser-Schnittstellen: fs.ts (Ordner = Map im Speicher), idb.ts (Map)
 * und die PDF-Erzeugung. Jedes „Fenster“ ist eine eigene Modulinstanz auf demselben Ordner.
 * Die Fälle stammen aus der unabhängigen Prüfung vom 03.12.2026.
 */
import { describe, expect, it, vi } from 'vitest';

type Folder = Map<string, string | Uint8Array>;
interface Env {
  folder: Folder;
  idb: Map<string, unknown>;
  downloads: string[];
  granted: boolean;
}

const newEnv = (): Env => ({ folder: new Map(), idb: new Map(), downloads: [], granted: true });

/** Eigener Browser (eigene Arbeitskopie) auf demselben Ordner. */
const otherBrowser = (env: Env): Env => ({ ...env, idb: new Map([['dirHandle', { name: 'Rechnungen' }]]) });

async function openWindow(env: Env) {
  vi.resetModules();
  const dir = { name: 'Rechnungen' };
  vi.doMock('../src/storage/idb', () => ({
    idbGet: async (k: string) => structuredClone(env.idb.get(k)),
    idbSet: async (k: string, v: unknown) => void env.idb.set(k, k === 'dirHandle' ? v : structuredClone(v)),
    idbDelete: async (k: string) => void env.idb.delete(k),
  }));
  vi.doMock('../src/storage/fs', () => ({
    hasFolderAccess: () => true,
    pickFolder: async () => {
      env.idb.set('dirHandle', dir);
      return dir;
    },
    restoreFolder: async () => (env.idb.get('dirHandle') ? { dir, granted: env.granted } : null),
    requestAccess: async () => (env.granted = true),
    forgetFolder: async () => void env.idb.delete('dirHandle'),
    safeFileName: (n: string) => n.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Beleg',
    writeFile: async (_d: unknown, path: string, data: string | Uint8Array) => void env.folder.set(path, data),
    readFile: async (_d: unknown, path: string) => (env.folder.has(path) ? { text: async () => String(env.folder.get(path)) } : null),
    fileExists: async (_d: unknown, path: string) => env.folder.has(path),
    listFiles: async (_d: unknown, path: string) =>
      [...env.folder.keys()]
        .filter((k) => k.startsWith(path + '/'))
        .map((k) => k.slice(path.length + 1))
        .sort(),
    removeFile: async (_d: unknown, path: string) => void env.folder.delete(path),
    download: (_data: unknown, name: string) => void env.downloads.push(name),
    pickFile: async () => null,
  }));
  vi.doMock('../src/einvoice', () => ({
    renderDocument: async (doc: { kind: string }) => ({ pdf: new Uint8Array([37, 80, 68, 70]), xml: doc.kind === 'rechnung' ? '<xml/>' : null }),
  }));
  const store = await import('../src/storage/store');
  const actions = await import('../src/domain/actions');
  await store.init();
  await store.flush();
  return { store, actions };
}
type Win = Awaited<ReturnType<typeof openWindow>>;

const onDisk = (env: Env) => JSON.parse(String(env.folder.get('daten.json')));
const names = (list: { name: string }[]) => list.map((c) => c.name);
const company = {
  name: 'A. Beispiel',
  street: 'Weg 1',
  zip: '70173',
  city: 'Stuttgart',
  country: 'DE',
  email: 'a@b.example',
  iban: 'DE89370400440532013000',
  taxNumber: '99/123/45678',
};
const kunde = (id: string, name: string) => ({ id, name, street: 'Str. 1', zip: '10115', city: 'Berlin', country: 'DE' });

function draftInvoice(w: Win, customerId: string): string {
  const d = w.actions.createDoc('rechnung', { customerId });
  w.actions.saveDoc({ ...d, subject: 'Honorar', items: [{ ...d.items[0]!, title: 'Beratung', unitPrice: 100 }] });
  return d.id;
}

async function setup(env: Env): Promise<Win> {
  env.idb.set('dirHandle', { name: 'Rechnungen' });
  const w = await openWindow(env);
  w.actions.saveSettings({ company });
  w.actions.saveCustomer(kunde('k1', 'Kunde Eins'));
  await w.store.flush();
  return w;
}

describe('Speicherung im Datenordner', () => {
  it('legt alle Daten in daten.json ab', async () => {
    const env = newEnv();
    const w = await setup(env);
    w.actions.saveCatalogItem({ id: 'l1', title: 'Stunde', unit: 'HUR', unitPrice: 95, vatRate: 19 });
    draftInvoice(w, 'k1');
    await w.store.flush();
    const disk = onDisk(env);
    expect(disk.settings.company.name).toBe('A. Beispiel');
    expect(names(disk.customers)).toEqual(['Kunde Eins']);
    expect(disk.catalog).toHaveLength(1);
    expect(disk.docs).toHaveLength(1);
    expect(w.store.getState().save.status).toBe('saved');
  });

  it('zwei Fenster mit je einer Änderung: das zweite meldet einen Konflikt, nichts geht verloren', async () => {
    const env = newEnv();
    const w1 = await setup(env);
    const w2 = await openWindow(otherBrowser(env));
    w1.actions.saveCustomer(kunde('kA', 'aus Fenster 1'));
    w2.actions.saveCustomer(kunde('kB', 'aus Fenster 2'));
    await w1.store.flush();
    await w2.store.flush();
    expect(w2.store.getState().save.status).toBe('conflict');
    expect(names(onDisk(env).customers)).toEqual(['Kunde Eins', 'aus Fenster 1']);
    expect(names(w2.store.getState().db.customers)).toContain('aus Fenster 2');
  });

  it('ein Fenster ohne eigene Änderungen übernimmt den neuen Ordnerstand', async () => {
    const env = newEnv();
    const w1 = await setup(env);
    const w2 = await openWindow(otherBrowser(env));
    w1.actions.saveCustomer(kunde('kA', 'aus Fenster 1'));
    await w1.store.flush();
    await w2.store.refreshFromFolder();
    expect(names(w2.store.getState().db.customers)).toEqual(['Kunde Eins', 'aus Fenster 1']);
    expect(w2.store.getState().save.status).toBe('saved');
  });

  it('zwei Fenster stellen nacheinander aus: keine doppelte Rechnungsnummer', async () => {
    const env = newEnv();
    const w1 = await setup(env);
    const w2 = await openWindow(otherBrowser(env));
    const r1 = await w1.actions.issueDoc(draftInvoice(w1, 'k1'));
    await w2.store.refreshFromFolder();
    const r2 = await w2.actions.issueDoc(draftInvoice(w2, 'k1'));
    expect(r1.doc.number).not.toBe(r2.doc.number);
    const issued = onDisk(env).docs.filter((d: { status: string }) => d.status === 'ausgestellt');
    expect(issued.map((d: { number: string }) => d.number).sort()).toEqual([r1.doc.number, r2.doc.number].sort());
  });

  it('ein Fenster mit veraltetem Stand kann nicht ausstellen', async () => {
    const env = newEnv();
    const w1 = await setup(env);
    const w2 = await openWindow(otherBrowser(env));
    const id2 = draftInvoice(w2, 'k1');
    await w1.actions.issueDoc(draftInvoice(w1, 'k1'));
    await expect(w2.actions.issueDoc(id2)).rejects.toThrow(/anderer Datenstand/);
    expect(onDisk(env).docs.filter((d: { status: string }) => d.status === 'ausgestellt')).toHaveLength(1);
  });

  it('ohne Zugriff auf den Ordner wird nicht ausgestellt', async () => {
    const env = newEnv();
    const w1 = await setup(env);
    const id = draftInvoice(w1, 'k1');
    await w1.store.flush();
    env.granted = false;
    const w = await openWindow(env);
    expect(w.store.getState().folder.status).toBe('locked');
    await expect(w.actions.issueDoc(id)).rejects.toThrow(/Zugriff auf den Datenordner/);
    expect(env.downloads).toEqual([]);
  });

  it('Arbeit ohne Zugriff wird nach „Zugriff erneuern“ nachgeschrieben', async () => {
    const env = newEnv();
    await setup(env);
    env.granted = false;
    const w = await openWindow(env);
    w.actions.saveCustomer(kunde('kX', 'ohne Zugriff angelegt'));
    await w.store.unlockFolder();
    await w.store.flush();
    expect(names(onDisk(env).customers)).toContain('ohne Zugriff angelegt');
  });

  it('erst ohne Ordner gearbeitet, dann Ordner mit vorhandenen Daten gewählt: Rückfrage statt Verlust', async () => {
    const env = newEnv();
    await setup(env);
    const fresh: Env = { ...env, idb: new Map() };
    const w = await openWindow(fresh);
    expect(w.store.getState().folder.status).toBe('none');
    w.actions.saveCustomer(kunde('kL', 'nur lokal'));
    await w.store.connectFolder();
    expect(w.store.getState().save.status).toBe('conflict');
    expect(names(w.store.getState().db.customers)).toEqual(['nur lokal']);
    expect(names(onDisk(env).customers)).toEqual(['Kunde Eins']);
    // Entscheidung für den Ordner: der lokale Stand bleibt als Datei in „Sicherungen“ erhalten.
    await w.store.resolveConflict('folder');
    expect(names(w.store.getState().db.customers)).toEqual(['Kunde Eins']);
    const kept = [...env.folder.keys()].filter((k) => k.startsWith('Sicherungen/verworfen-dieses-fenster'));
    expect(kept).toHaveLength(1);
    expect(String(env.folder.get(kept[0]!))).toContain('nur lokal');
  });

  it('leeres Profil und Ordner mit Daten: Daten werden ohne Rückfrage geladen', async () => {
    const env = newEnv();
    await setup(env);
    const w = await openWindow({ ...env, idb: new Map() });
    await w.store.connectFolder();
    expect(w.store.getState().save.status).toBe('saved');
    expect(names(w.store.getState().db.customers)).toEqual(['Kunde Eins']);
  });

  it('zurückgestellter Zähler: vorhandene Nummern werden übersprungen', async () => {
    const env = newEnv();
    const w = await setup(env);
    const r1 = await w.actions.issueDoc(draftInvoice(w, 'k1'));
    w.actions.saveSettings({ counters: {} });
    const r2 = await w.actions.issueDoc(draftInvoice(w, 'k1'));
    expect(r2.doc.number).not.toBe(r1.doc.number);
  });

  it('eine Rechnung lässt sich nur einmal stornieren', async () => {
    const env = newEnv();
    const w = await setup(env);
    const r = await w.actions.issueDoc(draftInvoice(w, 'k1'));
    const s1 = w.actions.createStorno(r.doc.id)!;
    const s2 = w.actions.createStorno(r.doc.id)!;
    await w.actions.issueDoc(s1.id);
    await expect(w.actions.issueDoc(s2.id)).rejects.toThrow(/bereits storniert/);
  });

  it('die Tagessicherung hält den Stand vor der ersten Änderung des Tages', async () => {
    const env = newEnv();
    const w = await setup(env);
    const backup = `Sicherungen/daten-${new Date().toISOString().slice(0, 10)}.json`;
    const before = String(env.folder.get(backup));
    w.actions.deleteCustomer('k1');
    await w.store.flush();
    expect(onDisk(env).customers).toHaveLength(0);
    expect(String(env.folder.get(backup))).toBe(before);
  });

  it('ausgestellte Belege behalten die Stammdaten vom Tag des Ausstellens', async () => {
    const env = newEnv();
    const w = await setup(env);
    const r = await w.actions.issueDoc(draftInvoice(w, 'k1'));
    w.actions.saveSettings({ company: { ...company, street: 'Neue Straße 9' } });
    const doc = w.store.getState().db.docs.find((d) => d.id === r.doc.id)!;
    expect(doc.issuer?.company.street).toBe('Weg 1');
  });
});
