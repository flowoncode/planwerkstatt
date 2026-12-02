# Validatoren

`validate.sh` prüft eine Datei mit allen drei üblichen Werkzeugen und gibt je Werkzeug eine Zeile PASS oder FAIL aus:

| Werkzeug | Version (geprüft am 02.12.2026) | Prüft | Bezug |
|---|---|---|---|
| Mustang CLI | 2.26.0 | ZUGFeRD/Factur-X: PDF/A-3, XMP, Schema, Schematron | github.com/ZUGFeRD/mustangproject (Releases) |
| veraPDF | 1.30.4 | PDF/A-3b unabhängig von Mustang | Maven Central `org.verapdf.apps:greenfield-apps` (Installer) |
| KoSIT-Validator | 1.6.3 | XML gegen EN 16931 und XRechnung | github.com/itplr-kosit/validator (Releases) |
| XRechnung-Konfiguration | 2026-08-31 (XRechnung 3.0.2) | Szenarien für den KoSIT-Validator | github.com/itplr-kosit/validator-configuration-xrechnung |

## Einrichtung

Java 17 oder neuer wird benötigt. Die Werkzeuge in einen Ordner legen, der so aussieht, und `validate.sh` dazu:

```
validators/
  validate.sh
  mustang/Mustang-CLI-2.26.0.jar
  kosit/validator-1.6.3-standalone.jar
  xr-config/scenarios.xml  (plus resources/ aus dem Konfigurationspaket)
  verapdf/verapdf          (Installationsordner von veraPDF)
```

## Aufruf

```
validators/validate.sh [-q] <datei.pdf|datei.xml>
```

Aus dem Projekt heraus prüft `scripts/validate-samples.sh` alle Beispielbelege auf einmal
(`VALIDATORS=/pfad/zu/validators scripts/validate-samples.sh`).

## Hinweise

- Der KoSIT-Validator kennt nur die Kennungen `urn:cen.eu:en16931:2017` und XRechnung 3.0. Andere Profile lehnt er mit „kein Szenario“ ab.
- Für das Profil EN 16931 meldet Mustang die XRechnung-Regeln nur als Hinweise (notices); das ist kein Fehler.
- Das CII-Schema des KoSIT-Validators erlaubt nur einen Verweis auf eine frühere Rechnung (BG-3).
