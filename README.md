# Rechnungs-App

Angebote und Rechnungen für ein Architekturbüro, als Web-App, die im Browser läuft und ihre Daten in einem Ordner auf dem eigenen Rechner ablegt. Rechnungen entstehen als E-Rechnung im Format ZUGFeRD/Factur-X (PDF/A-3 mit eingebetteter XML, Profil EN 16931), wahlweise als XRechnung.

Es gibt keinen Server und kein Benutzerkonto. Alle Daten bleiben auf dem Rechner.

## Was die App kann

- Angebote, Rechnungen, Abschlags- und Schlussrechnungen, Stornorechnungen
- Angebot in Rechnung umwandeln, Belege duplizieren
- Kunden und wiederverwendbare Leistungen verwalten
- Regelbesteuerung, Kleinunternehmer (§ 19 UStG), Reverse Charge; mehrere Steuersätze, Positions- und Gesamtrabatt, Skonto
- fortlaufende Nummernkreise, ausgestellte Belege sind unveränderlich
- Übersicht über offene, überfällige und bezahlte Rechnungen
- automatische Ablage von `daten.json`, PDF und XML im gewählten Ordner, tägliche Sicherung
- Prüfung der Pflichtangaben vor dem Ausstellen

## Einrichtung für die Anwenderin (Mac, Intel oder Apple Silicon)

1. **Google Chrome** (oder Microsoft Edge) installieren. Nur diese Browser können automatisch in einen Ordner speichern.
2. Die Adresse der App in Chrome öffnen und über das Symbol rechts in der Adressleiste **„App installieren“** wählen. Die App liegt danach im Dock und öffnet sich in einem eigenen Fenster.
3. Beim ersten Start einen **Datenordner** wählen, zum Beispiel einen neuen Ordner „Rechnungen“ in iCloud Drive oder unter Dokumente. Den Ordner im Finder mit Rechtsklick auf „Download behalten“ stellen, falls er in iCloud liegt.
4. Eigene Stammdaten eintragen (Anschrift, Steuernummer oder USt-IdNr., E-Mail, Bankverbindung) und die Besteuerung wählen.

Die App funktioniert danach auch ohne Internet. Auf einem neuen Rechner genügt es, die App zu installieren und denselben Ordner zu wählen.

In Safari und Firefox läuft die App nur im Notbetrieb: Sie speichert dort ausschließlich im Browser, gesichert wird von Hand über „Daten sichern“. Safari kann den Speicher nicht installierter Seiten nach einigen Tagen ohne Nutzung löschen. Für die tägliche Arbeit bitte Chrome oder Edge verwenden.

## Erscheinungsbild

Die Oberfläche folgt dem Auftritt der Planwerkstatt Knorr: dunkle Seitenleiste mit Logo, Grün als Akzent, Überschriften in Literata. Farben und Schriften stehen oben in `src/ui/styles.css`, das Logo als Vektorgrafik in `src/ui/components/Logo.tsx`, das Startbild in `src/ui/splash.tsx`. Das Logo ist Eigentum der Planwerkstatt Knorr und nicht Teil der freien Bestandteile dieses Projekts.

Für die Belege gibt es zwei Layouts (Einstellungen, „PDF und E-Rechnung“): „Klassisch“ mit Tabelle und Fußzeile sowie „Brief“ nach den bisherigen Rechnungen der Planwerkstatt, mit Briefkopf über die ganze Breite, den Positionen als Text mit Betrag und einer Spalte rechts für Anschrift, Bank und Steuerangaben. Der Briefkopf ist das hochgeladene Logo. Stammdaten wie Bankverbindung und Steuernummer stehen nur in der Datei `daten.json` im Datenordner der Anwenderin, nie in diesem Repository.

## Entwicklung

Voraussetzung: Node.js 22 oder neuer.

```
npm install
npm run dev        # Entwicklungsserver auf http://localhost:5173
npm test           # Berechnung, Nummernkreise, Prüfungen, XML- und PDF-Erzeugung
npm run build      # fertige App im Ordner dist/
npm run preview    # dist/ lokal ausliefern
```

Der Ordnerzugriff funktioniert unter `localhost` und unter HTTPS, nicht beim Öffnen von `dist/index.html` per Doppelklick.

## Veröffentlichen

Der Inhalt von `dist/` ist eine statische Website und läuft bei jedem Anbieter mit HTTPS, auch in einem Unterpfad.

- **GitHub Pages:** Die Datei `.github/workflows/pages.yml` baut und veröffentlicht die App bei jedem Push auf `main`. In den Repository-Einstellungen unter „Pages“ als Quelle „GitHub Actions“ wählen.
- **Cloudflare Pages, Netlify:** Build-Befehl `npm run build`, Ausgabeordner `dist`.

Die Adresse sollte dauerhaft dieselbe bleiben, weil der Browser Speicher und Ordnerfreigabe an die Adresse bindet. Nach einem Umzug wählt man den Datenordner einfach neu.

### Zugangsabfrage (optional)

Die App kann beim ersten Öffnen einmal je Gerät nach einer E-Mail-Adresse fragen. Erlaubte Adressen stehen als Prüfsumme in `zugang.json`:

```
npm run zugang -- name@beispiel.de     # trägt die Prüfsumme ein
```

Danach neu bauen und veröffentlichen. Ist die Liste leer, gibt es keine Abfrage. Die Abfrage hält zufällige Besucher fern, ist aber kein Zugriffsschutz, weil die Prüfung im Browser läuft; die Daten liegen ohnehin nur im Datenordner der Anwenderin.

Nach einer neuen Veröffentlichung zeigt die App „Neue Version verfügbar“ und lädt sie auf Klick.

## E-Rechnungen prüfen

```
VALIDATORS=/pfad/zu/validators scripts/validate-samples.sh
```

erzeugt zehn Beispielrechnungen in `out/samples/` und prüft sie mit Mustang, veraPDF und dem KoSIT-Validator. Einrichtung der Werkzeuge: `scripts/validatoren/LIESMICH.md`. Nach jeder Änderung an Berechnung, XML oder PDF muss dieser Lauf vollständig bestehen.

## Weiterlesen

- `docs/ARCHITEKTUR.md`: Entscheidungen, Aufbau, Erweiterung, bekannte Grenzen
- `docs/recherche/`: die zugrunde liegenden Recherchen mit Quellen

## Lizenzen

Die eingebettete Schrift Inter steht unter der SIL Open Font License (`src/einvoice/fonts/OFL.txt`). Die Überschriften der Oberfläche nutzen Literata, ebenfalls unter der SIL Open Font License (`src/ui/fonts/Literata-OFL.txt`). pdfkit und Preact stehen unter der MIT-Lizenz.
