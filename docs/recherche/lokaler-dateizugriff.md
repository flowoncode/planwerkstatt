# Recherche: Lokale Dateiablage für eine rein clientseitige Rechnungs-PWA auf macOS

Stand: 2026-12-02. Zielbild: PWA ohne Backend für eine Einzelperson (Architekt) auf einem MacBook (Apple Silicon, auch Intel), Daten und erzeugte Dateien (ZUGFeRD-PDF, XML, Datendatei/Backup) als echte Dateien in einem Ordner (z. B. iCloud Drive).

## Zur Belastbarkeit der Aussagen

- **[V] verifiziert**: heute aus der genannten Quelle abgerufen. Einschränkung: Die Seiten wurden über ein Abruf-Werkzeug gelesen, das den Inhalt zusammenfasst; Kompatibilitätstabellen von MDN wurden dabei teils nicht mitgeliefert, deshalb stammen Versionsangaben überwiegend von caniuse.
- **[G] aus Vorwissen**, heute nicht gegen eine Quelle geprüft.
- **[S] Schlussfolgerung** aus verifizierten Fakten.
- Nichts davon wurde auf einem echten Mac getestet. Die Punkte in Abschnitt 8 sollten vor der Festlegung auf dem Zielgerät ausprobiert werden.

## Kurzfassung

1. `showDirectoryPicker`/`showSaveFilePicker`/`showOpenFilePicker` gibt es Ende 2026 **nur in Chromium-Browsern** (Chrome, Edge). Safari (bis einschließlich der bei caniuse gelisteten Version 27.3 und Technology Preview) und Firefox (bis 164) unterstützen sie nicht, und WebKit lehnt sie ausdrücklich ab. Das gilt damit auch für Safari-„Zum Dock hinzufügen"-Web-Apps.
2. Die harte Anforderung „echte Dateien in einem Ordner, automatisch geschrieben" ist deshalb **nur mit Chrome oder Edge** erfüllbar. In Safari bleibt nur manueller Export/Import.
3. Empfehlung: App als statische Seite per HTTPS hosten (Daten bleiben lokal), in **Chrome als PWA installieren**, Ordner einmalig wählen, Handle in IndexedDB speichern, jede Änderung automatisch in den Ordner durchschreiben. IndexedDB ist nur Arbeitskopie und Cache, der Ordner ist die dauerhafte Wahrheit.

---

## 1. File System Access API: Unterstützung

| Browser | `showDirectoryPicker` / `showSaveFilePicker` | Quelle |
|---|---|---|
| Chrome (Desktop) | ja, ab 86 (bis 161 gelistet) | [V] caniuse |
| Edge | ja, ab 86 (bis 158 gelistet) | [V] caniuse |
| Safari macOS | **nein**, 3.1 bis 27.3 und Technology Preview | [V] caniuse |
| Safari iOS | nein, bis 27.2 | [V] caniuse |
| Firefox | **nein**, bis 164 | [V] caniuse |
| Brave | nur hinter einem Flag | [V] developer.chrome.com |

Quellen: https://caniuse.com/mdn-api_window_showdirectorypicker , https://caniuse.com/native-filesystem , https://developer.chrome.com/docs/capabilities/web-apis/file-system-access

**Ist `showDirectoryPicker` Ende 2026 in Safari verfügbar? Nein.** [V]
- caniuse führt Safari bis 27.3 als „nicht unterstützt"; für die Technology Preview zeigt die Gesamtseite ebenfalls „nicht unterstützt".
- MDN stuft die Methode als „Limited availability", experimentell, nicht Baseline ein. https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker
- WebKit-Bug 231706 („Implement File System standard"): Anne van Kesteren (Apple) schrieb dort 2023, man halte die Picker-Methoden für keine gute Idee, mit Verweis auf die WebKit-Standards-Position. Die jüngsten Kommentare (Oktober 2025) betreffen nur OPFS. Kein Hinweis auf eine geplante Umsetzung. https://bugs.webkit.org/show_bug.cgi?id=231706
- WebKit-Standards-Position Nr. 28: Begründung sinngemäß, man sehe keinen Weg, Zugriff auf das lokale Dateisystem so zu gewähren, dass die Interessen der Nutzer gewahrt bleiben. Ein formales Label war im Abruf nicht erkennbar; vorgeschlagen wurde „oppose". https://github.com/WebKit/standards-positions/issues/28
- Mozilla: Position „defer", in der Diskussion auch als „harmful" bezeichnet (Stand der Diskussion etwa 2020/21; eine neuere Änderung habe ich nicht gefunden). https://github.com/mozilla/standards-positions/issues/154

**Installierte Web-Apps**
- Safari „Zum Dock hinzufügen" (ab macOS Sonoma 14): läuft auf WebKit, also ohne Picker. [S] aus den obigen Fakten; Apple beschreibt die Web-Apps als von Safari unabhängig, mit eigenen Website-Daten. [V] https://support.apple.com/en-au/104996
- Chrome-/Edge-installierte PWA: volle API, und die Berechtigung bleibt nach einmaliger Erteilung dauerhaft bestehen (siehe unten). [V]

**Persistente Handles und Berechtigungen (Chrome)** [V] https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api
- `FileSystemHandle`-Objekte sind serialisierbar und lassen sich in IndexedDB ablegen.
- Ab Chrome 122 gibt es beim erneuten `requestPermission()` auf ein gespeichertes Handle eine Dreifach-Auswahl: „Dieses Mal zulassen", „Bei jedem Besuch zulassen", „Nicht zulassen". „Bei jedem Besuch" gilt unbegrenzt bis zum Widerruf.
- **Installierte PWA: Berechtigungen bleiben nach der ersten Erteilung automatisch erhalten, der Dreifach-Dialog entfällt.**
- Ohne dauerhafte Erteilung endet der Zugriff, wenn der letzte Tab des Origins geschlossen wird; außerdem kann er entzogen werden, wenn ein Tab längere Zeit im Hintergrund lag.
- Wird der Dialog mehr als dreimal abgelehnt oder weggeklickt, erscheint er nicht mehr, nur noch der normale Berechtigungsdialog.
- Widerruf jederzeit über die Website-Einstellungen oder das Symbol in der Adressleiste.
- Nicht geprüft: ob sich dieses Verhalten zwischen Chrome 122 und der aktuellen Version (um 161) geändert hat. Ich habe keine Hinweise darauf gefunden, aber auch keine Bestätigung.

**Weitere Rahmenbedingungen** [V] MDN
- Nur im sicheren Kontext (HTTPS oder localhost).
- Die Picker brauchen eine Nutzergeste (Klick), sonst `SecurityError`.
- Optionen: `mode: "readwrite"`, `id` (Browser merkt sich das Startverzeichnis je ID), `startIn: "documents"`.
- Chrome sperrt sensible Orte. `~/Library` ist gesperrt, aber `~/Library/Mobile Documents` (dort liegt iCloud Drive) wurde 2021 ausdrücklich freigegeben (Chromium-Commit „FSA: Allowlist iCloud files on Mac", Bug 1207876). [V] https://chromium.googlesource.com/chromium/src/+/d80c5454fb9bcc77d7f195a3014af274630c93cf
- Der Benutzerordner selbst sowie die Wurzeln von Dokumente/Schreibtisch/Downloads lassen sich nicht direkt wählen, Unterordner schon. [G] Deshalb einen eigenen Unterordner wie „Rechnungen-App" verwenden.

## 2. OPFS, Speicherlimits, 7-Tage-Löschung, `persist()`

**OPFS**
- Baseline „Widely available" seit März 2023; Safari ab 15.2, Firefox ab 111, Chrome ab 86. [V] MDN, developer.chrome.com
- Für den Nutzer unsichtbar, keine echten Dateien im Finder, unterliegt dem Speicherkontingent, wird beim Löschen der Website-Daten mit gelöscht. [V] https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system
- `createWritable()` ist laut MDN seit September 2025 browserübergreifend verfügbar (Safari 26 hat es für OPFS nachgezogen). [V] MDN und Bug 231706
- **Folge:** OPFS erfüllt die Anforderung „echte Dateien im Ordner" nicht. Es taugt nur als interner Arbeitsspeicher und bringt gegenüber IndexedDB für kleine JSON-Daten keinen Vorteil. [S]

**Kontingente** [V] https://webkit.org/blog/14403/updates-to-storage-policy/ und MDN „Storage quotas and eviction criteria"
- Safari ab 17: bis 60 % der Platte je Origin, 80 % gesamt. Home-Screen- und Dock-Web-Apps haben dieselben Kontingente wie der Browser.
- Chrome/Edge: bis 60 % der Platte je Origin.
- Für Rechnungsdaten ist das Kontingent nie der Engpass. [S]

**Safaris 7-Tage-Löschung (ITP)**
- Bei aktiver Verhinderung von Cross-Site-Tracking löscht Safari alle per Skript beschreibbaren Daten eines Origins, wenn es an sieben Tagen Browser-Nutzung keine Interaktion mit der Seite gab. Betroffen: IndexedDB, LocalStorage, Service-Worker-Registrierungen und Cache. [V] https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/ und MDN
- OPFS wird im Blogpost von 2020 nicht genannt (damals nicht vorhanden); als per Skript beschreibbarer Origin-Speicher ist es mit hoher Wahrscheinlichkeit ebenso betroffen. [S]
- Web-Apps auf dem Home-Bildschirm sind laut WebKit „nicht Teil von Safari" und haben einen **eigenen Tageszähler**, der nur bei Nutzung der App läuft; WebKit erwartet nicht, dass deren First-Party-Daten gelöscht werden, und würde das als schweren Fehler ansehen. [V] gleiche Quelle
- Dass dies genauso für macOS-Dock-Web-Apps gilt, sagt keine der abgerufenen Quellen wörtlich. Es ist plausibel, weil WebKit Home-Screen- und Dock-Web-Apps 2023 gemeinsam behandelt und Apple Dock-Web-Apps als von Safari getrennt beschreibt. [S]
- In einem normalen Safari-Tab greift die Regel in vollem Umfang. Wer die App zwei Wochen nicht öffnet, aber Safari nutzt, kann die Daten verlieren. [S] aus [V]

**`navigator.storage.persist()`** [V] MDN, webkit.org
- Chrome und Safari entscheiden ohne Dialog anhand von Heuristiken; Firefox fragt den Nutzer.
- WebKit nennt als Beispiel für die Heuristik, ob die Seite als Home-Screen-Web-App geöffnet ist. Origins im persistenten Modus werden bei Speicherdruck nicht verdrängt.
- Ob `persist()` in Safari auch die 7-Tage-Regel aufhebt, steht in keiner der Quellen. Nicht darauf verlassen.
- Immer aufrufen, Ergebnis anzeigen, aber nie als Datensicherung betrachten.

## 3. Rückfallwege in Safari

| Technik | Status | Bewertung |
|---|---|---|
| `<input type="file">` | überall | Öffnen der Datendatei, nur lesend, kein Zurückschreiben |
| `<input webkitdirectory>` | Safari macOS ab 11.1, Chrome ab 30, Firefox ab 50 [V] https://caniuse.com/input-file-directory | Ordner einlesen (Momentaufnahme), nur lesend |
| Blob + `a[download]` | überall [G] | landet im Download-Ordner; Zielordner bestimmt der Browser, kein Überschreiben, es entstehen „daten (2).json" |
| Web Share API | Safari macOS ab 12.1 [V] https://caniuse.com/web-share | Teilen-Menü; „In Dateien sichern" wie auf iOS gibt es auf dem Mac so nicht [G]; eher für Mail-Versand der PDF |
| Drag and Drop | `DataTransferItem.getAsFileSystemHandle()` nur Chromium [V]; Safari liefert `File` bzw. `webkitGetAsEntry()` [G] | in Safari nur lesend |

**Tragfähiger Ablauf in Safari** [S]
1. Arbeitsdaten in IndexedDB, `persist()` anfragen, App möglichst als Dock-Web-App nutzen.
2. „Datendatei öffnen" über `<input type="file">`, mit Versions- und Zeitstempelprüfung gegen den lokalen Stand.
3. „Sichern" erzeugt einen Download `rechnungen-daten-2026-12-02.json`; PDF und XML einzeln oder gesammelt als ZIP.
4. Deutlich sichtbarer Hinweis „Ungesicherte Änderungen seit …" und Erinnerung beim Schließen.
5. Der Nutzer muss die Dateien selbst aus „Downloads" in den iCloud-Ordner verschieben.

Das ist benutzbar, erfüllt aber die harte Anforderung nicht automatisch. Es sollte nur Notbetrieb sein. Die Bibliothek `browser-fs-access` kapselt genau diese Umschaltung zwischen API und Rückfall. [V] developer.chrome.com

## 4. HTTPS, localhost, file://

- Service Worker brauchen HTTPS; `localhost` gilt als sicherer Ursprung. [V] https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers
- `file://`: MDN erwähnt es nicht ausdrücklich, verlangt aber einen sicheren Kontext. Service Worker registrieren sich dort nicht, die App ist nicht installierbar, und der Speicher-Origin ist unzuverlässig. [G]/[S] Für dieses Projekt ungeeignet.

**Optionen für eine nicht technische Person**

| Option | Bewertung |
|---|---|
| **Statisches Hosting (GitHub Pages, Cloudflare Pages)** | Beste Wahl. HTTPS inklusive, keine Installation, kein Gatekeeper. Nach dem ersten Laden hält der Service Worker die App offline lauffähig. Die Rechnungsdaten verlassen den Rechner nicht, nur der Programmcode kommt vom Server. |
| Lokaler Mini-Server | Braucht entweder ein eigenes Programm (unsigniert, also dasselbe Gatekeeper-Problem) oder Terminal-Befehle. `python3` ist auf aktuellen macOS-Versionen nicht ohne Nachinstallation der Entwicklerwerkzeuge vorhanden. [G] Muss bei jedem Start laufen. Für diese Zielperson nicht zumutbar. |
| `file://` | scheidet aus, siehe oben. |

**Ehrliche Einschränkungen des Hostings** [S]
- Der Speicher und die Ordner-Berechtigung hängen am **Origin**. Ändert sich die Adresse (anderer Hoster, andere Domain), sind IndexedDB-Inhalt und gespeichertes Handle weg. Deshalb von Anfang an eine stabile Adresse wählen, am besten eine eigene Domain, und den Ordner als Wahrheit behandeln: Dann genügt nach einem Umzug „Ordner neu verbinden".
- Wer das Hosting kontrolliert, kann Code ausliefern, der Lese- und Schreibzugriff auf den freigegebenen Ordner hat. Konto mit Zwei-Faktor-Schutz, keine fremden Skripte von CDNs, strenge Content-Security-Policy.
- Bei einem öffentlichen GitHub-Pages-Repository ist der Quellcode öffentlich (die Daten nicht).
- Updates über den Service Worker bewusst steuern („Neue Version verfügbar, neu laden"), damit ein Schemawechsel nicht mitten in der Arbeit passiert.

## 5. Risiken bei einem iCloud-Drive-Ordner

Verifiziert:
- Chrome erlaubt iCloud-Drive-Ordner ausdrücklich (siehe Abschnitt 1).
- Seit macOS Sonoma sind ausgelagerte iCloud-Dateien „dataless": Metadaten und Größe bleiben sichtbar, der Inhalt fehlt lokal und wird beim Zugriff nachgeladen. [V] https://eclecticlight.co/2023/10/25/macos-sonoma-has-changed-icloud-drive-radically/
- `createWritable()` schreibt in eine temporäre Datei und ersetzt das Ziel erst bei `close()`. [V] MDN

Schlussfolgerungen und Vorwissen (nicht getestet):
- **Ausgelagerte Dateien:** Das Lesen einer dataless-Datei löst einen Download aus; offline oder bei langsamem Netz kann `getFile()`/`text()` hängen oder fehlschlagen. Gegenmittel: für den Ordner „Download behalten" aktivieren (ab macOS Sequoia [G]) oder „Mac-Speicher optimieren" abschalten; in der App Lesefehler abfangen und nie eine leere Datei als „keine Daten" deuten.
- **Synchronisationskonflikte:** Bei nur einem Mac praktisch kein Risiko. Wird die Datei auf einem zweiten Gerät geändert, legt iCloud Konfliktkopien an oder ersetzt die Datei unter der laufenden App. Gegenmittel: vor jedem Schreiben `lastModified` und einen Revisionszähler in der Datei mit dem zuletzt gelesenen Stand vergleichen; bei Abweichung nicht überschreiben, sondern nachfragen.
- **Temporärdatei:** Chrome legt neben dem Ziel eine `.crswap`-Datei an [G]; iCloud kann sie kurz mitsynchronisieren. Harmlos, aber nach einem Absturz können Reste liegen bleiben; beim Start aufräumen oder ignorieren.
- **Halb synchronisierte Stände:** Ein Schreibvorgang ist lokal atomar, der Upload nicht sofort. Für eine Einzelperson unkritisch.
- **Schreibhäufigkeit:** Nicht bei jedem Tastendruck schreiben, sondern gebündelt (1 bis 2 Sekunden Verzögerung), sonst entstehen unnötig viele Uploads.
- **Positiv:** iCloud liefert nebenbei eine Fernsicherung, und Time Machine erfasst den Ordner.

Insgesamt ist der iCloud-Ordner vertretbar, wenn die App defensiv schreibt und zusätzlich datierte Sicherungskopien im selben Ordner führt.

## 6. Empfehlung

### Browser
**Google Chrome, App als PWA installiert** („App installieren" bzw. „Seite als App installieren"). Edge ist gleichwertig. Beide sind signierte, notarisierte Universal-Binaries für Intel und Apple Silicon, also ohne Gatekeeper-Problem. [G] Die installierte PWA erscheint mit eigenem Symbol im Dock, und nur dort bleibt die Ordner-Berechtigung laut Chrome ohne weiteren Dialog erhalten. Safari und Firefox werden unterstützt, aber nur im eingeschränkten Export/Import-Modus, mit klarem Hinweis in der Oberfläche.

### Speicherarchitektur
1. **Ordner = dauerhafte Wahrheit.** Struktur zum Beispiel:
   - `daten.json` (alle Stammdaten, Angebote, Rechnungen, mit `schemaVersion` und `revision`)
   - `Rechnungen/2026/RE-2026-0012.pdf` und `.xml`
   - `Angebote/2026/…`
   - `Sicherungen/daten-2026-12-02.json` (rollierend, z. B. die letzten 30 Tage)
2. **IndexedDB = Arbeitskopie und Ablage für das Directory-Handle.** Schnelle Oberfläche, Offline-Puffer, falls der Ordner gerade nicht erreichbar ist.
3. **Automatisches Durchschreiben** nach jeder Änderung, gebündelt, über eine Warteschlange (nie zwei Schreibvorgänge gleichzeitig).
4. **Beim Start abgleichen:** Datei lesen, `revision` mit IndexedDB vergleichen, den neueren Stand übernehmen, bei echter Abweichung nachfragen.
5. **Rückfall** ohne Picker-API: IndexedDB plus manueller Export/Import, mit `persist()` und Sicherungserinnerung.
6. **Statusanzeige** dauerhaft sichtbar: „Gespeichert in …/Rechnungen-App um 14:32" oder „Ordner nicht verbunden".

### Fallstricke
- **Erneute Abfrage nach Neustart:** Im normalen Tab ist das Handle nach dem Neustart im Zustand `prompt`. `requestPermission()` braucht eine Nutzergeste, deshalb beim Start nur `queryPermission()` und bei Bedarf eine Schaltfläche „Ordner wieder verbinden" zeigen. In der installierten PWA sollte das entfallen (auf dem Zielgerät prüfen).
- **Handle-Verlust:** Löschen der Website-Daten, anderer Browser, anderes Chrome-Profil, anderer Origin, Neuinstallation des Macs. Die App muss ohne Handle starten können und den Ordner neu einlesen.
- **Ordner verschoben, umbenannt oder gelöscht:** Zugriffe werfen `NotFoundError`; abfangen und neu verbinden lassen.
- **Mehrere Tabs oder Fenster:** Standardmodus von `createWritable` ist „siloed", der zuletzt schließende Schreiber gewinnt. [V] Mit der Web Locks API (`navigator.locks`) nur einem Fenster das Schreiben erlauben und Änderungen per `BroadcastChannel` verteilen; alternativ zweites Fenster schreibgeschützt.
- **Atomares Schreiben:** Immer vollständig über `createWritable()` → `write()` → `close()`. Erst `close()` macht die Änderung sichtbar; ein Absturz davor lässt die alte Datei unversehrt. Fehler bei `close()` behandeln (Chrome kann dort wegen Sicherheitsprüfung mit `AbortError` abbrechen).
- **Nie ungeprüft überschreiben:** Vor dem Schreiben prüfen, ob sich die Datei seit dem letzten Lesen geändert hat.
- **Beschädigte oder leere Datei:** JSON-Parsing absichern, bei Fehler auf die jüngste Sicherung verweisen, nicht mit leerem Stand weiterarbeiten.
- **Hintergrund-Entzug:** Im Tab kann Chrome die Berechtigung nach längerer Zeit im Hintergrund entziehen; jeder Schreibversuch muss `NotAllowedError` abfangen und den Zustand „nicht verbunden" anzeigen.
- **Gesetzliche Aufbewahrung:** Ausgestellte Rechnungen nicht stillschweigend überschreiben; bei vorhandener Datei neue Fassung mit Suffix ablegen. [S]

### Code-Hinweise

Erkennung der Fähigkeiten:

```js
const hasFsAccess = 'showDirectoryPicker' in window && window.isSecureContext;
```

Ordner wählen (nur in einem Klick-Handler) und Handle speichern:

```js
async function connectFolder() {
  const dir = await window.showDirectoryPicker({
    id: 'rechnungen', mode: 'readwrite', startIn: 'documents',
  });
  await idbSet('dirHandle', dir);   // Handle ist strukturiert klonbar
  await navigator.storage.persist?.();
  return dir;
}
```

Berechtigung beim Start prüfen, ohne Dialog:

```js
async function restoreFolder() {
  const dir = await idbGet('dirHandle');
  if (!dir) return { state: 'none' };
  const opts = { mode: 'readwrite' };
  const state = await dir.queryPermission(opts);   // 'granted' | 'prompt' | 'denied'
  return { dir, state };
}

// nur aus einer Nutzergeste aufrufen:
async function reconnect(dir) {
  return (await dir.requestPermission({ mode: 'readwrite' })) === 'granted';
}
```

Lese- und Schreibrecht in einem Schritt mit `mode: 'readwrite'` anfordern, das spart einen zweiten Dialog. [V]

Atomar schreiben, mit Sperre gegen parallele Fenster:

```js
async function writeFile(dir, path, data) {
  return navigator.locks.request('fs-write', async () => {
    const parts = path.split('/');
    const name = parts.pop();
    for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true });
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();          // schreibt in Temporärdatei
    try {
      await w.write(data);                        // String, Blob oder ArrayBuffer
      await w.close();                            // erst hier wird ersetzt
    } catch (e) {
      await w.abort().catch(() => {});
      throw e;
    }
  });
}
```

Änderung von außen erkennen:

```js
const file = await (await dir.getFileHandle('daten.json')).getFile();
if (file.lastModified !== lastSeenModified) { /* neu laden oder nachfragen */ }
```

Fehlerbehandlung nach `e.name`: `NotAllowedError` (Berechtigung fehlt, „wieder verbinden" anbieten), `NotFoundError` (Ordner oder Datei weg), `AbortError` (Nutzer hat abgebrochen oder Sicherheitsprüfung), `NoModificationAllowedError` (Sperre), `QuotaExceededError`.

Rückfall-Export:

```js
function download(blob, name) {
  const a = Object.assign(document.createElement('a'),
    { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
```

## 7. Was verifiziert ist und was nicht

Verifiziert (Quelle heute abgerufen): Unterstützungsstand der Picker in Chrome, Edge, Safari, Firefox; ablehnende Haltung von WebKit; Chrome-Regeln zu dauerhaften Berechtigungen und installierten PWAs; iCloud-Freigabe in Chromium; 7-Tage-Regel und eigener Zähler für Home-Screen-Web-Apps; Kontingente; `persist()`-Heuristiken; Verhalten von `createWritable`; HTTPS/localhost für Service Worker; `webkitdirectory`- und Web-Share-Unterstützung.

Nicht verifiziert oder nur erschlossen: Übertragung der Home-Screen-Ausnahme auf macOS-Dock-Web-Apps; Wirkung von `persist()` auf die 7-Tage-Regel; konkretes Verhalten von Chrome bei ausgelagerten iCloud-Dateien und Konfliktkopien; `.crswap`-Benennung; „Download behalten" ab Sequoia; Universal-Binary- und Notarisierungsstatus von Chrome und Edge; unverändertes Berechtigungsverhalten in der aktuellen Chrome-Version; Verhalten von `file://`.

## 8. Vor der Festlegung auf dem Zielgerät testen

1. Chrome-PWA installieren, iCloud-Unterordner wählen, Mac neu starten: Ist `queryPermission()` sofort `granted`?
2. Dasselbe im normalen Tab mit „Bei jedem Besuch zulassen".
3. Datei im Finder auslagern („Download entfernen"), dann in der App lesen, einmal online, einmal offline.
4. `daten.json` von außen ändern, während die App offen ist: Wird die Abweichung erkannt?
5. Zwei Fenster gleichzeitig öffnen und in beiden ändern.
6. Auf einem Intel-Mac mit der ältesten dort möglichen Chrome-Version gegenprüfen.

## Quellen

- https://caniuse.com/mdn-api_window_showdirectorypicker
- https://caniuse.com/native-filesystem
- https://caniuse.com/input-file-directory
- https://caniuse.com/web-share
- https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker
- https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable
- https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system
- https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist
- https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers
- https://developer.chrome.com/docs/capabilities/web-apis/file-system-access
- https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api
- https://chromium.googlesource.com/chromium/src/+/d80c5454fb9bcc77d7f195a3014af274630c93cf
- https://webkit.org/blog/14403/updates-to-storage-policy/
- https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
- https://bugs.webkit.org/show_bug.cgi?id=231706
- https://github.com/WebKit/standards-positions/issues/28
- https://github.com/mozilla/standards-positions/issues/154
- https://support.apple.com/en-au/104996
- https://eclecticlight.co/2023/10/25/macos-sonoma-has-changed-icloud-drive-radically/
