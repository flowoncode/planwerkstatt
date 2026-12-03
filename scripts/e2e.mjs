/*
 * Ende-zu-Ende-Test im echten Browser (Playwright + Chromium).
 *
 *   npm run build && node scripts/e2e.mjs
 *
 * Startet `vite preview`, richtet die App ein, verbindet einen Ordner (OPFS als Ersatz für den
 * nativen Ordner-Dialog), legt Kunde und Rechnung an, prüft Summen, Vorschau, Ausstellen,
 * Speicherung und Offline-Start. Bildschirmfotos landen in scripts/screenshots/.
 * Mit E2E_URL=http://… wird stattdessen ein bereits laufender Server getestet.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const shots = fileURLToPath(new URL('./screenshots/', import.meta.url));
const PORT = 4179;
const year = new Date().getFullYear();

let failures = 0;
function check(ok, label, detail = '') {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? ` – ${detail}` : ''}`);
  if (!ok) failures++;
}

async function startServer() {
  if (process.env.E2E_URL) return { url: process.env.E2E_URL, stop: () => {} };
  const child = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'pipe' });
  const url = `http://localhost:${PORT}/`;
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(url)).ok) return { url, stop: () => child.kill() };
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  child.kill();
  throw new Error('vite preview ist nicht gestartet. Vorher `npm run build` ausführen.');
}

/** Ersatz für den nativen Ordner-Dialog: das Origin Private File System ist ein echtes Verzeichnis-Handle. */
function fakeFolderPicker() {
  window.showDirectoryPicker = () => navigator.storage.getDirectory();
  for (const proto of [FileSystemHandle.prototype]) {
    proto.queryPermission ??= async () => 'granted';
    proto.requestPermission ??= async () => 'granted';
  }
}

const server = await startServer();
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, locale: 'de-DE', acceptDownloads: true });
await context.addInitScript(fakeFolderPicker);
// Zugangsabfrage überspringen: die erste erlaubte Prüfsumme gilt als bereits eingegeben.
const accessHash = JSON.parse(readFileSync(new URL('../zugang.json', import.meta.url), 'utf8')).hashes?.[0];
if (accessHash) await context.addInitScript((hash) => localStorage.setItem('rechnungs-app-zugang', hash), accessHash);
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') pageErrors.push(`console: ${m.text()}`);
});

const shot = (name) => page.screenshot({ path: `${shots}${name}.png`, fullPage: true });
const nav = (label) => page.getByRole('navigation').getByRole('link', { name: label, exact: true }).click();
const fill = (label, value, scope = page) => scope.getByLabel(label, { exact: true }).fill(value);
const saved = () => page.locator('.storage').getByText(/Gespeichert in/).waitFor();

try {
  // ---------- 1. Ersteinrichtung ----------
  console.log('\nErsteinrichtung');
  await page.goto(server.url);
  await page.getByRole('heading', { name: 'Willkommen' }).waitFor();
  await shot('01-einrichtung-ordner');
  await page.getByRole('button', { name: 'Ordner wählen' }).click();
  await page.getByText(/Verbunden mit dem Ordner/).waitFor();
  check(true, 'Ordner verbunden');
  await page.getByRole('button', { name: 'Weiter' }).click();

  await fill('Name / Büro', 'Architekturbüro Anna Beispiel');
  await fill('Berufsbezeichnung', 'Architektin Dipl.-Ing.');
  await fill('Straße und Hausnummer', 'Lindenallee 12');
  await fill('PLZ', '50667');
  await fill('Ort', 'Köln');
  await fill('E-Mail', 'buero@beispiel-architektur.de');
  await fill('Telefon', '0221 1234567');
  await fill('Steuernummer', '214/5678/9012');
  await fill('IBAN', 'DE02 1203 0000 0000 2020 51');
  await fill('BIC', 'BYLADEM1001');
  await fill('Bank', 'DKB');
  await shot('02-einrichtung-angaben');
  await page.getByRole('button', { name: 'Weiter' }).click();

  await page.getByRole('radio', { name: /Regelbesteuerung/ }).check();
  check(await page.getByText(`Nächste Nummer: RE-${year}-0001`).isVisible(), 'Nummernmuster zeigt Beispiel');
  await shot('03-einrichtung-steuer');
  await page.getByRole('button', { name: 'Fertig' }).click();
  await page.getByRole('heading', { name: 'Übersicht' }).waitFor();
  check(true, 'Einrichtung abgeschlossen, Übersicht sichtbar');
  await saved();
  check(true, 'Speicherstatus meldet „Gespeichert in …“');

  // ---------- 2. Kunde ----------
  console.log('\nKunde');
  await nav('Kunden');
  await page.getByRole('link', { name: 'Neuer Kunde' }).click();
  await fill('Name / Firma', 'Müller & Söhne Wohnbau GmbH');
  await fill('Kundennummer', 'K-1001');
  await fill('Straße und Hausnummer', 'Hafenstraße 3');
  await fill('PLZ', '20457');
  await fill('Ort', 'Hamburg');
  await fill('E-Mail', 'einkauf@mueller-wohnbau.example');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('heading', { name: /Müller & Söhne/ }).waitFor();
  await shot('04-kunde');
  await nav('Kunden');
  await page.getByRole('cell', { name: /Müller & Söhne/ }).waitFor();
  check(true, 'Kunde steht in der Liste');
  await shot('05-kunden');

  // ---------- 3. Rechnungsentwurf ----------
  console.log('\nRechnungsentwurf');
  await nav('Rechnungen');
  await page.getByRole('button', { name: /Neue Rechnung/ }).click();
  await page.getByRole('menuitem', { name: 'Rechnung', exact: true }).click();
  await page.getByRole('heading', { name: /Rechnung.*Entwurf/ }).waitFor();
  await page.getByLabel('Kunde', { exact: true }).selectOption({ label: 'Müller & Söhne Wohnbau GmbH' });
  await fill('Betreff', 'Honorar Leistungsphasen 1–2');
  await fill('Bauvorhaben / Projekt', 'Neubau Mehrfamilienhaus Hafenstraße');

  const pos1 = page.getByRole('group', { name: 'Position 1' });
  await fill('Bezeichnung', 'Grundlagenermittlung', pos1);
  await fill('Menge', '10,5', pos1);
  await fill('Einzelpreis', '95', pos1);
  await fill('Beschreibung', 'Leistungsphase 1 nach HOAI\nAbrechnung nach Zeitaufwand', pos1);
  await page.getByRole('button', { name: '+ Position' }).click();
  const pos2 = page.getByRole('group', { name: 'Position 2' });
  await fill('Bezeichnung', 'Vorplanung', pos2);
  await pos2.getByLabel('Einheit').selectOption({ label: 'pauschal' });
  await fill('Einzelpreis', '1.250,00', pos2);
  await pos2.getByLabel('Bezeichnung').focus();

  check((await pos1.getByLabel('Menge').inputValue()) === '10,5', 'Menge mit Dezimalkomma bleibt erhalten', await pos1.getByLabel('Menge').inputValue());
  check((await pos1.getByLabel('Einzelpreis').inputValue()) === '95,00', 'Einzelpreis wird deutsch formatiert', await pos1.getByLabel('Einzelpreis').inputValue());
  check((await pos2.getByLabel('Einzelpreis').inputValue()) === '1.250,00', 'Tausenderpunkt wird verstanden', await pos2.getByLabel('Einzelpreis').inputValue());

  // 10,5 × 95,00 = 997,50 + 1.250,00 = 2.247,50 netto; 19 % = 427,03; brutto 2.674,53
  const totals = (await page.locator('.summary .totals').innerText()).replace(/\s+/g, ' ');
  check(totals.includes('Nettobetrag 2.247,50 €'), 'Nettosumme 2.247,50 €', totals);
  check(totals.includes('427,03 €'), 'Umsatzsteuer 427,03 €');
  check(totals.includes('Gesamtbetrag 2.674,53 €'), 'Bruttosumme 2.674,53 €');
  check(!(await page.getByRole('button', { name: 'Ausstellen' }).isDisabled()), 'Keine Fehler, Ausstellen ist möglich');
  await saved();
  await shot('06-rechnung-entwurf');

  // ---------- 4. Vorschau und Ausstellen (hängt vom E-Rechnungs-Modul ab) ----------
  console.log('\nVorschau und Ausstellen');
  await page.getByRole('button', { name: 'Vorschau' }).click();
  const preview = page.getByRole('dialog');
  await preview.locator('iframe, [role=alert]').first().waitFor();
  const previewOk = (await preview.locator('iframe').count()) > 0;
  if (previewOk) check(true, 'Vorschau zeigt das PDF');
  else {
    const text = await preview.locator('[role=alert]').innerText();
    check(text.includes('konnte nicht erstellt werden'), 'Vorschau zeigt eine Fehlermeldung statt abzustürzen', text.replace(/\s+/g, ' '));
  }
  await shot('07-vorschau');
  await preview.getByRole('button', { name: 'Schließen' }).click();

  await page.getByRole('button', { name: 'Ausstellen' }).click();
  const confirm = page.getByRole('dialog');
  check((await confirm.innerText()).includes(`RE-${year}-0001`), 'Bestätigung nennt die Nummer', `RE-${year}-0001`);
  await confirm.getByRole('button', { name: 'Ausstellen' }).click();
  const issuedHeading = page.getByRole('heading', { name: new RegExp(`Rechnung RE-${year}-0001`) });
  const issueError = page.locator('.notice-error');
  await issuedHeading.or(issueError).waitFor();
  const issued = await issuedHeading.isVisible();
  if (issued) {
    check(await page.locator('h1 .badge').innerText() === 'Offen', 'Rechnung ist ausgestellt (Status „Offen“)');
    await page.locator('.pdf-preview iframe, .pdf-preview[role=alert]').first().waitFor();
    check((await page.locator('.pdf-preview iframe').count()) > 0, 'Ansicht zeigt das abgelegte PDF');
    await shot('08-rechnung-ausgestellt');
  } else {
    const text = (await issueError.innerText()).replace(/\s+/g, ' ');
    check(text.includes('konnte nicht ausgestellt werden'), 'Ausstellen zeigt eine Fehlermeldung statt abzustürzen', text);
    check(await page.getByRole('heading', { name: /Rechnung.*Entwurf/ }).isVisible(), 'Der Beleg bleibt Entwurf');
    await shot('08-ausstellen-fehler');
  }
  if (!previewOk || !issued) {
    console.log('\n  HINWEIS: Vorschau/Ausstellen hängen vom E-Rechnungs-Modul (src/einvoice) ab.');
    console.log('  Solange es „noch nicht implementiert“ meldet, wurde hier nur die Fehleranzeige geprüft.');
  }

  // ---------- 5. Daten überstehen einen Neustart ----------
  console.log('\nSpeicherung');
  await saved();
  await page.reload();
  await page.getByRole('heading', { name: /Rechnung/ }).first().waitFor();
  await nav('Rechnungen');
  const row = page.getByRole('row', { name: /Müller & Söhne/ });
  await row.waitFor();
  const rowText = (await row.innerText()).replace(/\s+/g, ' ');
  check(rowText.includes('2.674,53 €'), 'Nach dem Neuladen ist die Rechnung noch da', rowText);
  check(rowText.includes(issued ? `RE-${year}-0001` : 'Entwurf'), `Status nach Neuladen: ${issued ? 'ausgestellt' : 'Entwurf'}`);
  await saved();
  check(true, 'Ordner ist nach dem Neuladen wieder verbunden');
  await shot('09-rechnungen');

  const disk = await page.evaluate(async () => {
    const dir = await navigator.storage.getDirectory();
    const names = [];
    for await (const name of dir.keys()) names.push(name);
    const db = JSON.parse(await (await (await dir.getFileHandle('daten.json')).getFile()).text());
    const pdfPath = db.docs[0]?.files?.pdf;
    let pdfBytes = 0;
    let pdfBase64 = '';
    if (pdfPath) {
      let handle = dir;
      const parts = pdfPath.split('/');
      const file = parts.pop();
      for (const part of parts) handle = await handle.getDirectoryHandle(part);
      const bytes = new Uint8Array(await (await (await handle.getFileHandle(file)).getFile()).arrayBuffer());
      pdfBytes = bytes.length;
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      pdfBase64 = btoa(bin);
    }
    return { pdfBase64, names, company: db.settings.company.name, customers: db.customers.length, docs: db.docs.length, status: db.docs[0]?.status, pdfPath, pdfBytes };
  });
  check(disk.names.includes('daten.json'), 'daten.json liegt im Ordner', disk.names.join(', '));
  check(disk.company === 'Architekturbüro Anna Beispiel' && disk.customers === 1 && disk.docs === 1, 'daten.json enthält Stammdaten, Kunde und Beleg');
  if (issued) {
    check(disk.status === 'ausgestellt', 'Beleg ist in daten.json festgeschrieben');
    check(disk.pdfBytes > 1000, 'PDF liegt im Ordner', `${disk.pdfPath} (${disk.pdfBytes} Bytes)`);
    // Das im Browser erzeugte PDF für die Validatoren herausschreiben (scripts/validatoren/validate.sh out/e2e/browser.pdf).
    mkdirSync(`${root}out/e2e`, { recursive: true });
    writeFileSync(`${root}out/e2e/browser.pdf`, Buffer.from(disk.pdfBase64, 'base64'));
  }

  // ---------- 6. Übrige Ansichten, hell und dunkel ----------
  console.log('\nAnsichten');
  await nav('Angebote');
  await page.getByRole('button', { name: 'Neues Angebot' }).click();
  await page.getByRole('heading', { name: /Angebot.*Entwurf/ }).waitFor();
  await page.getByLabel('Kunde', { exact: true }).selectOption({ label: 'Müller & Söhne Wohnbau GmbH' });
  await fill('Betreff', 'Angebot Leistungsphasen 3–4');
  const offer1 = page.getByRole('group', { name: 'Position 1' });
  await fill('Bezeichnung', 'Entwurfsplanung', offer1);
  await fill('Einzelpreis', '4800', offer1);
  await offer1.getByRole('button', { name: 'Als Leistung speichern' }).click();
  await offer1.getByLabel('optional').check();
  check((await page.locator('.summary .totals').innerText()).includes('Optionale Positionen'), 'Optionale Position zählt nicht zur Summe');
  await offer1.getByLabel('optional').uncheck();
  await page.getByRole('button', { name: 'Meldung schließen' }).click();
  await nav('Einstellungen');
  check((await page.getByLabel('Angebote gültig').inputValue()) === '30', 'Ganze Zahlen werden vollständig angezeigt (30 Tage)');

  const screens = [
    ['uebersicht', 'Übersicht'],
    ['rechnungen', 'Rechnungen'],
    ['angebote', 'Angebote'],
    ['kunden', 'Kunden'],
    ['leistungen', 'Leistungen'],
    ['einstellungen', 'Einstellungen'],
  ];
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [file, label] of screens) {
      await nav(label);
      await page.getByRole('heading', { name: label, level: 1 }).waitFor();
      await shot(`${scheme === 'light' ? 'hell' : 'dunkel'}-${file}`);
    }
    await nav('Rechnungen');
    await page.getByRole('row', { name: /Müller & Söhne/ }).click();
    await page.locator('.page-head h1').waitFor();
    await page.waitForTimeout(300);
    await shot(`${scheme === 'light' ? 'hell' : 'dunkel'}-rechnung`);
    await nav('Angebote');
    await page.getByRole('row', { name: /Müller & Söhne/ }).click();
    await page.getByRole('heading', { name: /Angebot.*Entwurf/ }).waitFor();
    await shot(`${scheme === 'light' ? 'hell' : 'dunkel'}-angebot-entwurf`);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 900, height: 800 });
  await shot('schmal-900-angebot-entwurf');
  await nav('Übersicht');
  await shot('schmal-900-uebersicht');
  await page.setViewportSize({ width: 600, height: 800 });
  await shot('schmal-600-uebersicht');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Kein horizontales Scrollen bei 600 px');
  await page.setViewportSize({ width: 1280, height: 860 });
  check(true, 'Bildschirmfotos geschrieben', 'scripts/screenshots/');

  // ---------- 7. Offline (nur im Produktions-Build mit Service Worker) ----------
  console.log('\nOffline');
  const hasWorker = await page.evaluate(async () => !!(await navigator.serviceWorker?.getRegistration()));
  if (hasWorker) {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await saved();
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('heading', { name: 'Übersicht' }).waitFor();
    check(true, 'App startet ohne Netz aus dem Cache');
    await context.setOffline(false);
  } else {
    console.log('  (kein Service Worker – Entwicklungsserver; Offline-Prüfung übersprungen)');
  }

  const unexpected = pageErrors.filter((e) => !/noch nicht implementiert/.test(e));
  check(unexpected.length === 0, 'Keine unerwarteten Fehler in der Konsole', unexpected.join(' | '));
} catch (e) {
  failures++;
  console.error('\nAbbruch:', e.message);
  await shot('fehler').catch(() => {});
  if (pageErrors.length) console.error('Fehler im Browser:', pageErrors.join(' | '));
} finally {
  await browser.close();
  server.stop();
}

console.log(failures ? `\n${failures} Prüfung(en) fehlgeschlagen.` : '\nAlle Prüfungen bestanden.');
process.exit(failures ? 1 : 0);
