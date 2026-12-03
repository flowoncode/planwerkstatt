# Architektur und Entscheidungen

Stand: 02.12.2026. Die ausführlichen Recherchen mit Quellen liegen in `docs/recherche/`.

## Ziel

Eine Rechnungs- und Angebots-App für eine freiberufliche Architektin, die gesetzeskonforme E-Rechnungen (ZUGFeRD/Factur-X, wahlweise XRechnung) erzeugt, ihre Daten als echte Dateien in einem lokalen Ordner ablegt, auf Intel- und Apple-Silicon-Macs läuft und klein genug bleibt, um sie zu verstehen und zu erweitern.

## Entscheidungen

### 1. Web-App (PWA) ohne Server

Eine native, unsignierte macOS-App scheitert an Gatekeeper. Eine PWA läuft im Browser, der bereits signiert ist und als Universal-Binary für beide Prozessorarchitekturen vorliegt. Es gibt kein Backend: Rechnen, PDF- und XML-Erzeugung passieren im Browser, die Daten verlassen den Rechner nicht.

Folge: Die App muss einmal über HTTPS ausgeliefert werden (statisches Hosting, etwa GitHub Pages oder Cloudflare Pages). Ein Service Worker hält sie danach offline lauffähig. Von `file://` aus funktionieren weder Service Worker noch Ordnerzugriff. Speicher und Ordnerfreigabe hängen an der Adresse, deshalb sollte die Adresse von Anfang an stabil sein.

### 2. Lokale Dateien: File System Access API, Chrome oder Edge

Nur Chromium-Browser können einen Ordner dauerhaft lesen und beschreiben (`showDirectoryPicker`). Safari und Firefox bieten das nicht und WebKit lehnt es ausdrücklich ab. Die Architektin nutzt deshalb **Chrome oder Edge und installiert die App dort als PWA**; in der installierten App bleibt die Ordnerfreigabe erhalten. iCloud-Drive-Ordner sind in Chromium ausdrücklich erlaubt.

- **Der Ordner ist die Wahrheit.** `daten.json` enthält alle Stammdaten und Belege, daneben liegen die erzeugten PDF/XML nach Jahr sortiert und tägliche Sicherungen.
- **IndexedDB ist nur Arbeitskopie** und Ablage für das Ordner-Handle. Geht sie verloren, genügt „Ordner verbinden“.
- **Schreiben** erfolgt gebündelt, vollständig und atomar (`createWritable` ersetzt die Datei erst bei `close()`), geschützt durch eine Web-Lock-Sperre.
- **Fremde Änderungen** (zweites Fenster, zweites Gerät) erkennt die App an einer zufälligen Kennung je gespeichertem Stand (`writeId`), nicht an einem Zähler. Liegt im Ordner etwas anderes, als dieses Fenster zuletzt gelesen oder geschrieben hat, wird nie überschrieben: Ohne eigene Änderungen übernimmt das Fenster den Ordnerstand, mit eigenen Änderungen fragt es nach. Der verworfene Stand bleibt als Datei unter `Sicherungen/` erhalten.
- **Ausstellen** läuft unter einer eigenen Sperre, gleicht vorher mit dem Ordner ab und setzt in Chrome und Edge den verbundenen Ordner voraus. Jede Nummer wird gegen die vorhandenen Belege geprüft. Der Beleg merkt sich die eigenen Stammdaten vom Tag des Ausstellens (`issuer`).
- **Tagessicherung:** Vor dem ersten Schreiben eines Tages wird der bisherige Stand unter dem Tagesdatum abgelegt und an diesem Tag nicht mehr überschrieben.
- Solange nicht in den Ordner gespeichert wird, steht das als Hinweis oben auf jeder Seite.
- **Safari/Firefox** funktionieren im Rückfallmodus: Arbeitskopie im Browser, Sichern und Laden über Download und Dateiauswahl. Das ist als Notbetrieb gedacht.

Ordneraufbau:

```
<Datenordner>/
  daten.json
  Rechnungen/2026/RE-2026-0001 Kunde.pdf   (bei XRechnung zusätzlich .xml)
  Angebote/2026/AN-2026-0001 Kunde.pdf
  Sicherungen/daten-2026-12-02.json         (letzte 30 Tage)
```

### 3. E-Rechnung: ZUGFeRD-Profil EN 16931, XRechnung als Schalter

Standard ist ZUGFeRD/Factur-X im Profil **EN 16931 (COMFORT)**: ein PDF/A-3b mit eingebetteter `factur-x.xml`. Das erfüllt die deutsche E-Rechnungspflicht und bleibt für Menschen lesbar. Für öffentliche Auftraggeber lässt sich in den Einstellungen auf **XRechnung 3.0** umschalten; dann entsteht zusätzlich die reine XML-Datei, und die strengeren Pflichtfelder (Leitweg-ID, Kontaktangaben) werden vor dem Ausstellen geprüft.

Angebote sind keine E-Rechnungen und werden als einfaches PDF/A-3b ohne XML erzeugt.

### 4. Bibliotheken: pdfkit plus eigener XML-Schreiber

- **pdfkit** erzeugt PDF/A-3b in einem Durchgang (eingebettete Schriften, sRGB-Ausgabeprofil, XMP, Dateianhang) und läuft im Browser. Getestete Alternativen: `@cantoo/pdf-lib` besteht die Validatoren ebenfalls, ist aber größer und die PDF/A-Funktionen sind jünger; das alte `pdf-lib` ist unbetreut und erzeugt kein PDF/A; `node-zugferd`, `zugferd-generator` und `@stafyniaksacha/facturx` laufen nicht im Browser.
- Die **CII-XML** schreibt die App selbst (`src/einvoice/cii.ts`, rund 280 Zeilen). Fertige Generatoren sind entweder nicht browserfähig oder sehr groß, und Reihenfolge- und Rundungsregeln sollen unter eigener Testabdeckung stehen. Vorbilder für Datenmodell und Zuordnung: Mustangproject (Java), `gflohr/e-invoice-eu`, `horstoeko/zugferd`, `akretion/factur-x`.
- **Preact** für die Oberfläche (klein, vertraute Komponentenstruktur), **Vite** als Build, **Vitest** für Tests. Kein CSS-Framework, kein Zustands-Framework, kein Service-Worker-Framework.
- Schrift im PDF: **Inter** (SIL Open Font License), als Datei Teil der App.

### 5. Rechnen in Cent, Steuer je Steuersatz

Alle Beträge sind ganze Cent. Jede Position wird gerundet, die Umsatzsteuer wird je Steuersatz aus der gerundeten Summe berechnet (EN 16931, BR-CO-10 bis BR-CO-17). PDF und XML entstehen aus derselben Berechnung (`calcTotals`), können also nicht voneinander abweichen.

### 6. Unveränderliche Belege und lückenlose Nummern

Nur Entwürfe sind änderbar. Beim Ausstellen prüft die App die Pflichtangaben, vergibt die nächste Nummer, erzeugt die Dateien und schreibt den Beleg fest, in dieser Reihenfolge, damit bei einem Fehler keine Nummer verbraucht wird. Korrekturen laufen über eine Stornorechnung. Vorhandene Belegdateien werden nie überschrieben.

### 7. Fachliche Zuordnungen

| Fall | Abbildung |
|---|---|
| Rechnung, Schlussrechnung | Belegart 380 |
| Abschlagsrechnung | Belegart 326 (Teilrechnung) |
| Stornorechnung | Belegart 381 mit positiven Beträgen und Verweis auf die Ursprungsrechnung (BG-3) |
| Schlussrechnung mit Abschlägen | erhaltene Zahlungen als Summe in BT-113, Einzelheiten je Abschlagsrechnung im Freitext BT-22 (BMF-Schreiben vom 15.10.2026) und im PDF mit enthaltener Umsatzsteuer |
| Kleinunternehmer § 19 UStG | Steuerkategorie E mit Befreiungstext; ohne USt-IdNr. dient die Steuernummer als Verkäuferkennung (BT-29) |
| Reverse Charge | Steuerkategorie AE, Code VATEX-EU-AE, USt-IdNr. beider Seiten |
| Skonto | Text plus maschinenlesbare Zeile `#SKONTO#TAGE=…#PROZENT=…#` |
| Rechnung an Privatperson | Hinweis auf die zweijährige Aufbewahrungspflicht (§ 14 Abs. 4 Satz 1 Nr. 9 UStG) im PDF und in BT-22, gesteuert über das Kundenmerkmal „Privatperson“ |
| Abschläge in der Schlussrechnung | je Abschlagsrechnung Bruttobetrag, enthaltene Umsatzsteuer und die auf die erhaltene Zahlung entfallende Umsatzsteuer (§ 14 Abs. 5 Satz 2 UStG) |
| Leistungsstand einer Leistungsphase | über die Menge (z. B. 0,6), nicht als Rabatt |

Zwei Punkte sollte die Steuerberatung der Architektin bestätigen, weil es dazu keine verbindliche amtliche Festlegung gibt: Kategorie E für Kleinunternehmer und Belegart 326 für Abschlagsrechnungen. Beide lassen sich an je einer Stelle in `cii.ts` ändern.

## Aufbau des Codes

```
src/
  domain/      Fachlogik ohne Browser-Abhängigkeit
    types.ts       Datenmodell (eine Datei, kommentiert)
    calc.ts        Summen, Rundung, Formatierung
    numbering.ts   Nummernkreise
    validate.ts    Pflichtangaben vor dem Ausstellen
    defaults.ts    Voreinstellungen, Schema-Migration
    actions.ts     alle Änderungen am Datenbestand (einzige Schreibstelle der Oberfläche)
  einvoice/    E-Rechnung
    cii.ts         CII-XML nach EN 16931 / XRechnung
    pdf.ts         PDF/A-3b-Layout mit pdfkit, Einbettung der XML
    xmp.ts         Factur-X-Metadaten
    fonts.ts       Schriften
  storage/     Speicherung
    store.ts       Zustand, Abgleich Ordner und Arbeitskopie, Schreibwarteschlange
    fs.ts          Ordnerzugriff, Download-Rückfall
    idb.ts         IndexedDB
  ui/          Oberfläche (Preact)
tests/         Vitest: Berechnung, Nummern, Prüfung, XML/PDF-Erzeugung
scripts/       validate-samples.sh, End-to-End-Test, Validatoren
```

Die Oberfläche greift nur über `domain/actions.ts` und den Zustand aus `storage/store.ts` auf Daten zu. `domain/calc.ts`, `types.ts` und `einvoice/` kennen weder Oberfläche noch Speicher und lassen sich einzeln testen.

## Erweitern

- **Neues Feld im Datenmodell:** in `types.ts` ergänzen, Voreinstellung in `defaults.ts`, bei Bedarf `SCHEMA_VERSION` erhöhen und in `migrate()` einen Schritt hinzufügen. Alte Datendateien bleiben lesbar.
- **Anderes Ausgabeformat** (UBL-XRechnung, EN 16931-1:2026, ZUGFeRD EXTENDED): ein weiterer Schreiber neben `cii.ts`, der dieselben `calcTotals`-Ergebnisse verwendet, plus ein Eintrag in `PROFILES`.
- **Anderes Layout:** nur `pdf.ts`. Dort gibt es zwei Layouts (`Settings.layout`): `klassisch` und `brief` (Funktionen `drawBrief…` und `drawSidebar`). Die E-Rechnungs-XML ist vom Layout unabhängig.
- **Weitere Belegarten** (Mahnung, Auftragsbestätigung): `DocKind`/`InvoiceType` erweitern, Titel in `labels.ts`, Texte in `pdf.ts`.
- **Mehrere Nutzer oder Geräte:** `storage/store.ts` ist die einzige Stelle, die weiß, wo Daten liegen. Ein Server- oder Sync-Speicher ersetzt dieses Modul, ohne Fachlogik oder Oberfläche zu berühren.

## Qualitätssicherung

Eine unabhängige Prüfung am 03.12.2026 hat Lücken in Speicherung und Eingabeprüfung gefunden; sie sind behoben und als Tests festgehalten (`tests/storage.test.ts`, Fälle in `tests/domain.test.ts`). Die Eingabeprüfung (`domain/validate.ts`) sperrt alles, was eine formal ungültige E-Rechnung ergäbe: USt-IdNr. ohne Ländercode, IBAN mit falscher Prüfziffer, Rabatt außerhalb 0 bis 100 %, unvollständiges Skonto, fehlende Fälligkeit, mehr als vier Nachkommastellen. Zeichen, die die PDF-Schrift nicht kennt, werden ersetzt (`clean` in `pdf.ts`), weil PDF/A sie verbietet.

`scripts/validate-samples.sh` erzeugt fünfzehn Beispielrechnungen (fünf davon im Brief-Layout; Standard, Rabatt und Skonto, mehrere Steuersätze über mehrere Seiten, Kleinunternehmer, Reverse Charge, Abschlag, Schluss, Storno, XRechnung, Minimalangaben) und prüft jede als PDF und als XML mit Mustang, veraPDF und dem KoSIT-Validator. Nach jeder Änderung an `cii.ts`, `pdf.ts` oder `calc.ts` muss dieser Lauf bestehen.

## Bekannte Grenzen

- Nur Euro, nur deutsche Oberfläche und deutsche Belegtexte.
- Ein Nutzer, ein Gerät zur selben Zeit. Gleichzeitiges Arbeiten auf zwei Geräten im selben iCloud-Ordner wird erkannt, aber nicht zusammengeführt.
- Kein Empfang und keine Anzeige fremder E-Rechnungen, kein Versand per E-Mail, keine DATEV-Schnittstelle, keine Honorarermittlung nach HOAI-Tafeln.
- ZUGFeRD 2.5 / Factur-X 1.09 (CII D22B) ist abwärtskompatibel; die App erzeugt die seit Jahren stabile D16B-Struktur des Profils EN 16931, die alle aktuellen Prüfwerkzeuge annehmen.
- Auf einem echten Mac noch zu prüfen: Bleibt die Ordnerfreigabe der installierten Chrome-App nach einem Neustart erhalten, und verhält sich ein ausgelagerter iCloud-Ordner sauber (Empfehlung: für den Datenordner „Download behalten“ aktivieren).
