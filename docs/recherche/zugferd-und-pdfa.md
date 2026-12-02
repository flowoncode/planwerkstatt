# Recherche: ZUGFeRD / Factur-X / XRechnung für eine rein clientseitige Rechnungs-PWA (Architekturbüro)

Stand: 2026-12-02. Experimente liegen in `/tmp/claude-0/-home-user/45cf911d-2285-508a-a49d-c8dcff77e0cb/scratchpad/exp-zugferd`.

## 0. Kurzfassung und Empfehlung

- **Profil:** ZUGFeRD/Factur-X im Profil **EN 16931 (COMFORT)**, BT-24 = `urn:cen.eu:en16931:2017`, Anhang `factur-x.xml`, `AFRelationship = Alternative`, PDF/A-3b. Das erfüllt die deutsche B2B-E-Rechnungspflicht. Zusätzlich die XRechnung-Pflichtfelder immer mitbefüllen; dann sind das Profil XRECHNUNG und eine reine XRechnung-CII-XML nur ein Schalter (anderer BT-24-Wert, anderer Dateiname).
- **Bibliotheken:** **pdfkit 0.21** (offizieller Browser-Build, `subset: 'PDF/A-3b'`, `doc.file()`, `doc.appendXML()`) plus ein **eigener, kleiner CII-Serializer** in TypeScript. Alternative mit gleichem Ergebnis: `@cantoo/pdf-lib` 2.11 mit `embedFacturX()`. Keine der fertigen ZUGFeRD-npm-Bibliotheken ist für den Browser tauglich genug, um sie als Kern zu nehmen.
- **Wichtigste Einschränkung:** Beide PDF-Routen wurden hier gebaut, als Browser-Bundle ausgeführt und strukturell inspiziert, aber **nicht mit veraPDF, Mustang oder dem KoSIT-Validator geprüft** (Download der Validatoren war in dieser Sitzung nicht möglich bzw. nicht erlaubt; das übernimmt der andere Agent). Die XML-Beispiele sind dagegen gegen XSD und EN-16931-Schematron geprüft.

### Was geprüft ist und was nicht

| Aussage | Status |
|---|---|
| CII-Skelett (Abschnitt 4.3) und Varianten Kleinunternehmer, Schlussrechnung, Reverse Charge | **Geprüft:** XSD Factur-X 1.07.3 EN16931 (xmllint) sowie XSD 1.09 + EN-16931-Schematron über `@stafyniaksacha/facturx` `check({schematron:true})`; eine absichtlich falsche Summe wurde als BR-CO-15 erkannt |
| pdfkit-Browser-Bundle erzeugt PDF mit `/AF`, `/AFRelationship /Alternative`, `/Subtype /text#2Fxml`, `Params/ModDate`, OutputIntent `GTS_PDFA1` mit sRGB-ICC, Trailer-`/ID`, XMP mit `pdfaid` und `fx:`-Schema, eingebettetem CID-Font | **Geprüft** durch Inspektion der Ausgabedatei |
| Dieselben Dateien sind veraPDF-/Mustang-sauber | **Nicht geprüft** |
| Regeltexte BR-CO-10 bis 17, BR-E/AE/O, BR-DEC, BR-CL-01, BR-DE-x, Skonto-Regex | **Geprüft:** aus den offiziellen Schematron-Quellen (CEN, KoSIT) gelesen |
| Profil-URNs, erlaubte XMP-Werte | **Geprüft:** Mustang-Quelltext (`Profiles.java`, `PDFValidator.java`) |
| Versionsstände ZUGFeRD 2.5.2, XRechnung 4.0-Vorabversion, BMF-Schreiben 15.10.2026 | **Geprüft:** per Webrecherche, Quellen jeweils verlinkt |
| Kleinunternehmer = Kategorie E | **Abgeleitet:** Marktpraxis und Gesetzeslogik; die KoSIT/FeRD-Zuordnungstabelle sagt dazu nichts |
| HOAI-, GoBD-, § 27 Abs. 38 UStG-Details, PDF/A-Klauselnummern | **Aus Fachwissen**, in dieser Sitzung nicht am Primärtext nachgeprüft; vor Produktivnutzung mit Steuerberatung abstimmen |

---

## 1. Versionen, Status, Profilwahl

### 1.1 Aktuelle Stände

| Standard | Stand Dezember 2026 | Quelle |
|---|---|---|
| ZUGFeRD / Factur-X | **ZUGFeRD 2.5.2 = Factur-X 1.09.2**, Informationspaket vom 04.08.2026, wirksam ab 01.09.2026. Korrigendum, vor allem EXTENDED; in BASIC WL/BASIC/EN16931 nur Umbenennung BR-CO-27 → CII-SR-470. Basis UN/CEFACT CII **D22B**, abwärtskompatibel zu D16B. Laut FeRD ist ein weiteres Release für Herbst 2026 angekündigt; ein ZUGFeRD 2.6 habe ich nicht gefunden. | [FeRD 2.5.2](https://www.ferd-net.de/en/downloads/publications/details/zugferd-252-english) |
| Vorgänger | 2.5 / 1.09 vom 10.06.2026 (nutzbar ab 01.07.2026, inzwischen im Archiv); 2.4 / 1.08 vom 04.12.2025 | [FeRD 2.5](https://www.ferd-net.de/publikationen-produkte/publikationen/detailseite/zugferd-25-english), [Pressemitteilung 2.5](https://fnfe-mpe.org/wp-content/uploads/2026/06/2026-06-10_ZUGFeRD-2.5_Factur-X_1.09_Press_Release_DE.pdf), [Meldung 2.4](https://fnfe-mpe.org/wp-content/uploads/2025/12/2025-12-04_ZUGFeRD_2.4_Factur-X_1.08_Meldung_DE.pdf) |
| XRechnung | **3.0.2** ist die produktive Fassung (BT-24 endet auf `xrechnung_3.0`). KoSIT-Schematron **2.6.0 vom 31.08.2026** („compatible with XRechnung 3.0"), Validator-Konfiguration v2026-08-31. **XRechnung 4.0** existiert seit September 2026 nur als Vorabversion, ausdrücklich nicht für den Produktiveinsatz; finale Fassung für Frühjahr 2027 angekündigt, Parallelbetrieb mit der bisherigen Fassung bis März 2029. | [KoSIT-Schematron CHANGELOG](https://raw.githubusercontent.com/itplr-kosit/xrechnung-schematron/master/CHANGELOG.md), [cosinex-Blog](https://blog.cosinex.de/2026/09/16/xrechnung-4-0-vorabversion-en-16931/), [Regelwerks-Register](https://kostenlose-erechnung.de/standards/) |
| EN 16931 | Bisher EN 16931-1:2017+A1:2019. **EN 16931-1:2026** ist ratifiziert (englisch seit März 2026, DIN EN 16931-1:2026-10 seit Oktober 2026), über 50 neue BTs, u. a. strukturierte Skonto-Felder. ZUGFeRD 2.5 nimmt Teile davon nur in EXTENDED vorweg. Validierungsartefakte der CEN: 1.3.16/1.3.17. | [cosinex-Blog](https://blog.cosinex.de/2026/09/16/xrechnung-4-0-vorabversion-en-16931/), [Mustang History](https://raw.githubusercontent.com/ZUGFeRD/mustangproject/master/History.md) |
| CII-Syntaxbindung | CEN/TS 16931-3-3 (UN/CEFACT CII). Namensräume enden unverändert auf `:100`, auch mit D22B. | Factur-X-XSD |
| Mustang | 2.27.0 vom 09.10.2026 (EN16931-Artefakte 1.3.17, XRechnung-Schematron 2.6); 2.25.0 brachte ZUGFeRD 2.5.2. | [Mustang History](https://raw.githubusercontent.com/ZUGFeRD/mustangproject/master/History.md) |

Folge für die App: Im Profil EN 16931 sind 2.3.x, 2.4 und 2.5.2 für eine einfache Dienstleistungsrechnung strukturgleich. BT-24 und XMP enthalten keine ZUGFeRD-Versionsnummer, man „zielt" also nicht auf eine Version, sondern muss gegen die jeweils aktuellen Schematron-Pakete bestehen. Regelpakete und Codelisten in Tests per Version pinnen.

### 1.2 Rechtslage (§ 14 UStG, § 27 Abs. 38 UStG)

- Seit 01.01.2025 ist eine E-Rechnung eine Rechnung in strukturiertem Format nach EN 16931. Alle inländischen Unternehmer müssen seitdem E-Rechnungen **empfangen** können.
- **Ausstellen:** bis 31.12.2026 dürfen noch alle sonstige Rechnungen (Papier, mit Zustimmung PDF) stellen; **bis 31.12.2027** nur noch Aussteller mit Vorjahresgesamtumsatz ≤ 800.000 EUR; ab 01.01.2028 Pflicht für alle inländischen B2B-Umsätze. Für die Architektin heißt das: 2027 voraussichtlich noch Wahlrecht, ab 2028 Pflicht. (Aus Fachwissen; die Anwendungsregelung des BMF-Schreibens vom 15.10.2026 bestätigt Übergangsregelungen bis 31.12.2027.)
- Ausnahmen: Kleinbetragsrechnungen bis 250 EUR (§ 33 UStDV), Rechnungen von Kleinunternehmern (§ 34a UStDV), B2C.
- Zulässig sind XRechnung und ZUGFeRD ab 2.0.1, **nicht** die Profile MINIMUM und BASIC WL. Bei hybriden Rechnungen ist allein der XML-Teil maßgeblich ([FeRD-Pressemitteilung 2.5](https://fnfe-mpe.org/wp-content/uploads/2026/06/2026-06-10_ZUGFeRD-2.5_Factur-X_1.09_Press_Release_DE.pdf); Factur-X-Spezifikation: MINIMUM/BASIC WL „stellen in Deutschland keine vollständigen Rechnungen im Sinne von § 14 UStG dar", [Spec 1.07.2 DE](https://easyfirma.net/wp-content/uploads/2024/12/1.-FACTUR-X-1.07.2-DE.pdf)).
- **Neu: BMF-Schreiben vom 15.10.2026** (GZ III C 5 - S 7287-a/00019/021/017), ergänzend zu den Schreiben vom 15.10.2024 und 15.10.2025 ([PDF beim ZDH](https://www.zdh.de/fileadmin/Oeffentlich/Steuern_und_Finanzen/Themen/E-Rechnung/20261015_BMF-Schreiben_E-Rechnung_final.pdf)). Für diese App relevant:
  - Rn. 3–4: Endrechnung darf bis 30.06.2030 die vereinnahmten Teilentgelte als Summe in **BT-113** absetzen, Details in **BT-22**; alternativ in einem eingebetteten Anhang, auf den der strukturierte Teil verweist.
  - Rn. 9: Die Finanzverwaltung empfiehlt die **Zuordnungstabelle von KoSIT/FeRD** für die Pflichtangaben ([xeinkauf.de](https://xeinkauf.de/xrechnung/ustg), [FeRD](https://www.ferd-net.de/faqs/pflichtangaben-in-e-rechnungen)).
  - Rn. 10–12: Leistungsbeschreibung muss im strukturierten Teil stehen; Details wie Stundennachweise dürfen in einen eingebetteten Anhang.
  - Rn. 20–21: Berichtigungen müssen ebenfalls E-Rechnungen sein; welcher Rechnungstyp für welche Korrekturart gilt, ist technisch noch nicht festgelegt.
  - Rn. 22–23: Ein Geschäftsregelfehler ist kein Formatfehler; umsatzsteuerlich bleibt die Datei grundsätzlich E-Rechnung, technisch gilt sie als nicht EN-16931-konform.
  - Bis 31.12.2026 ausgestellte E-Rechnungen, die nur die Schreiben von 2024/2025 erfüllen, werden nicht beanstandet.

### 1.3 Profile, Kennungen, XMP-Werte

Die URNs und XMP-Werte sind aus dem Mustang-Quelltext gelesen ([Profiles.java](https://raw.githubusercontent.com/ZUGFeRD/mustangproject/master/library/src/main/java/org/mustangproject/ZUGFeRD/Profiles.java), [PDFValidator.java](https://raw.githubusercontent.com/ZUGFeRD/mustangproject/master/validator/src/main/java/org/mustangproject/validator/PDFValidator.java)).

| Profil | BT-24 (`GuidelineSpecifiedDocumentContextParameter/ID`) | `fx:ConformanceLevel` | Dateiname | AFRelationship (DE) | Rechnung i. S. d. § 14 UStG |
|---|---|---|---|---|---|
| MINIMUM | `urn:factur-x.eu:1p0:minimum` | `MINIMUM` | `factur-x.xml` | `Data` | nein |
| BASIC WL | `urn:factur-x.eu:1p0:basicwl` | `BASIC WL` | `factur-x.xml` | `Data` | nein |
| BASIC | `urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic` | `BASIC` | `factur-x.xml` | `Alternative` | ja |
| **EN 16931 (COMFORT)** | **`urn:cen.eu:en16931:2017`** | **`EN 16931`** | **`factur-x.xml`** | **`Alternative`** | ja |
| EXTENDED | `urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended` | `EXTENDED` | `factur-x.xml` | `Alternative` | ja |
| XRECHNUNG | `urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0` | `XRECHNUNG` | **`xrechnung.xml`** | `Alternative` | ja |

- **BASIC** ist eine Teilmenge von EN 16931 (weniger Felder, trotzdem vollwertige Rechnung). **EN 16931** bildet das Kernmodell der Norm vollständig ab. **EXTENDED** geht darüber hinaus (z. B. strukturierte Skonto- und Vorauszahlungsangaben) und ist deshalb nur „conformant", nicht „compliant". **XRECHNUNG** ist EN 16931 plus die deutschen CIUS-Regeln (BR-DE-x); inhaltlich dieselbe CII-Struktur, nur strenger.
- `fx:Version`: für `factur-x.xml` immer **`1.0`** (Schema-Hauptversion, nicht die Spezifikationsversion). Für `xrechnung.xml` die XRechnung-Version, z. B. `3.0`; Mustang akzeptiert `1.0, 1p0, 2p0, 3p0, 1.2, 2.0, 2.1, 2.2, 2.3, 3.0`.
- `fx:DocumentType`: `INVOICE`.
- Erlaubte Dateinamen laut Mustang: `factur-x.xml`, `xrechnung.xml`, `zugferd-invoice.xml`/`ZUGFeRD-invoice.xml` (nur ZUGFeRD 1/2.0), `order-x.xml`.
- AFRelationship: Laut Spezifikation ist in Deutschland für BASIC, EN 16931 und EXTENDED „aus rechtlichen Gründen nur der Wert Alternative zulässig"; in Frankreich auch `Data` und `Source` ([Spec 1.07.2 DE](https://easyfirma.net/wp-content/uploads/2024/12/1.-FACTUR-X-1.07.2-DE.pdf), Abschnitt 5.3). Weder Mustang noch veraPDF prüfen den Wert, also selbst testen ([dev.to-Erfahrungsbericht](https://dev.to/pdfik/factur-x-zugferd-from-html-how-to-embed-en-16931-xml-in-a-pdfa-3-and-actually-pass-verapdf-and-pgn)).
- PDF/A-3a, -3b und -3u sind gleichermaßen zulässig; 3a wird für Barrierefreiheit empfohlen (Spec Abschnitt 2.2). Für die App reicht **3b**.

**Empfehlung zur Profilwahl:** EN 16931. BASIC bringt keinen Vorteil, EXTENDED wird von manchen Empfängersystemen nicht akzeptiert und ist nicht „compliant". Das Profil XRECHNUNG nur anbieten, wenn ein Empfänger es verlangt; öffentliche Auftraggeber wollen in der Regel die reine XML (dieselbe CII-Datei, ohne PDF).

---

## 2. PDF/A-3-Container: technische Anforderungen

### 2.1 Checkliste

Die Klauselangaben beziehen sich auf ISO 19005-3 in der Zählung von veraPDF (aus Fachwissen).

| Anforderung | Detail |
|---|---|
| Header | `%PDF-1.7` (mind. 1.4), zweite Zeile Binärkommentar mit vier Bytes > 127 (6.1.2) |
| Trailer | `/ID [<…> <…>]` vorhanden (6.1.3); keine Verschlüsselung (`/Encrypt` verboten) |
| XMP | Metadatenstrom am Katalog (`/Type /Metadata /Subtype /XML`), wohlgeformtes Paket; `pdfaid:part=3`, `pdfaid:conformance=B` (oder U/A) (6.6.4) |
| Extension Schema | Jede Nicht-Standard-Eigenschaft (`fx:*`) braucht eine Beschreibung im Block `pdfaExtension:schemas` (6.6.2.3) |
| Info ↔ XMP | In PDF/A-2/3 ist das Info-Dictionary nicht mehr synchronisationspflichtig wie in PDF/A-1; trotzdem identisch halten (Titel, Autor, Producer, Daten), weil manche Prüfer und Archive vergleichen |
| OutputIntent | `/OutputIntents [<< /Type /OutputIntent /S /GTS_PDFA1 /OutputConditionIdentifier (sRGB IEC61966-2.1) /DestOutputProfile … >>]`, ICC-Strom mit `/N 3`. Danach nur DeviceRGB/DeviceGray verwenden, **kein DeviceCMYK** (6.2.3, 6.2.4.3) |
| Schriften | Alle Schriften eingebettet, auch für unsichtbaren Text; keine der 14 Standardschriften ohne Einbettung; Breiten konsistent; kein `.notdef`-Glyph (6.2.11.x). `CIDSet` ist in PDF/A-2/3 optional, darf aber nicht unvollständig sein; am besten weglassen |
| Transparenz | In PDF/A-2/3 erlaubt. Mit vorhandenem OutputIntent ist keine Transparenzgruppe mit eigenem Farbraum nötig (6.2.10). PNG mit Alpha ist zulässig; trotzdem sparsam einsetzen |
| Bilder | Kein `/Interpolate true`, kein LZW; JPEG und Flate sind in Ordnung |
| Annotationen | Links brauchen das Print-Flag (`/F 4`); keine JavaScript-Aktionen (6.3, 6.5) |
| Anhang | Dateistrom `/Type /EmbeddedFile` mit **`/Subtype /text#2Fxml`** (6.8), `/Params << /ModDate … >>` (von Factur-X verlangt; `/Size`, `/CheckSum`, `/CreationDate` empfohlen) |
| File Specification | `/Type /Filespec`, **`/F`** und **`/UF`** = Dateiname, `/EF << /F ref >>` (Factur-X empfiehlt zusätzlich `/UF ref` in `/EF`), **`/AFRelationship /Alternative`**, `/Desc` optional |
| Verknüpfung | Filespec muss im Namensbaum `/Names /EmbeddedFiles` **und** im Array **`/AF`** des Katalogs stehen |
| Anzahl | Genau ein Rechnungs-XML; weitere Anhänge (z. B. Stundennachweis als PDF) sind erlaubt, brauchen aber ebenfalls MIME-Typ und AFRelationship (`Supplement` oder `Unspecified`) |

### 2.2 Vollständige XMP-Vorlage

Platzhalter in `{{…}}` ersetzen und XML-escapen (`& < >`). Datumsformat ISO 8601 mit Zeitzone. Das Paket unkomprimiert schreiben. Der Aufbau entspricht dem, was das pdfkit-Experiment tatsächlich erzeugt hat, ergänzt um `xmp:ModifyDate` und `xmp:MetadataDate`.

```xml
<?xpacket begin="&#xFEFF;" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">

    <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
      <pdfaid:part>3</pdfaid:part>
      <pdfaid:conformance>B</pdfaid:conformance>
    </rdf:Description>

    <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:format>application/pdf</dc:format>
      <dc:title>
        <rdf:Alt><rdf:li xml:lang="x-default">{{Titel, z. B. Rechnung RE-2026-0001}}</rdf:li></rdf:Alt>
      </dc:title>
      <dc:creator>
        <rdf:Seq><rdf:li>{{Autor, z. B. Name des Büros}}</rdf:li></rdf:Seq>
      </dc:creator>
      <dc:description>
        <rdf:Alt><rdf:li xml:lang="x-default">{{Betreff}}</rdf:li></rdf:Alt>
      </dc:description>
    </rdf:Description>

    <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
      <xmp:CreatorTool>{{Name der App}}</xmp:CreatorTool>
      <xmp:CreateDate>{{2026-12-02T10:15:00+01:00}}</xmp:CreateDate>
      <xmp:ModifyDate>{{2026-12-02T10:15:00+01:00}}</xmp:ModifyDate>
      <xmp:MetadataDate>{{2026-12-02T10:15:00+01:00}}</xmp:MetadataDate>
    </rdf:Description>

    <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
      <pdf:Producer>{{Producer, identisch zum Info-Dictionary}}</pdf:Producer>
    </rdf:Description>

    <!-- PDF/A Extension Schema: Beschreibung der fx:-Eigenschaften -->
    <rdf:Description rdf:about=""
        xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/"
        xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#"
        xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
      <pdfaExtension:schemas>
        <rdf:Bag>
          <rdf:li rdf:parseType="Resource">
            <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
            <pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>
            <pdfaSchema:prefix>fx</pdfaSchema:prefix>
            <pdfaSchema:property>
              <rdf:Seq>
                <rdf:li rdf:parseType="Resource">
                  <pdfaProperty:name>DocumentFileName</pdfaProperty:name>
                  <pdfaProperty:valueType>Text</pdfaProperty:valueType>
                  <pdfaProperty:category>external</pdfaProperty:category>
                  <pdfaProperty:description>The name of the embedded XML document</pdfaProperty:description>
                </rdf:li>
                <rdf:li rdf:parseType="Resource">
                  <pdfaProperty:name>DocumentType</pdfaProperty:name>
                  <pdfaProperty:valueType>Text</pdfaProperty:valueType>
                  <pdfaProperty:category>external</pdfaProperty:category>
                  <pdfaProperty:description>The type of the hybrid document in capital letters, e.g. INVOICE or ORDER</pdfaProperty:description>
                </rdf:li>
                <rdf:li rdf:parseType="Resource">
                  <pdfaProperty:name>Version</pdfaProperty:name>
                  <pdfaProperty:valueType>Text</pdfaProperty:valueType>
                  <pdfaProperty:category>external</pdfaProperty:category>
                  <pdfaProperty:description>The actual version of the standard applying to the embedded XML document</pdfaProperty:description>
                </rdf:li>
                <rdf:li rdf:parseType="Resource">
                  <pdfaProperty:name>ConformanceLevel</pdfaProperty:name>
                  <pdfaProperty:valueType>Text</pdfaProperty:valueType>
                  <pdfaProperty:category>external</pdfaProperty:category>
                  <pdfaProperty:description>The conformance level of the embedded XML document</pdfaProperty:description>
                </rdf:li>
              </rdf:Seq>
            </pdfaSchema:property>
          </rdf:li>
        </rdf:Bag>
      </pdfaExtension:schemas>
    </rdf:Description>

    <!-- Factur-X / ZUGFeRD -->
    <rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#">
      <fx:DocumentType>INVOICE</fx:DocumentType>
      <fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>
      <fx:Version>1.0</fx:Version>
      <fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>
    </rdf:Description>

  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>
```

Für das Profil XRECHNUNG: `fx:DocumentFileName` = `xrechnung.xml`, `fx:Version` = `3.0`, `fx:ConformanceLevel` = `XRECHNUNG`.

Mit pdfkit schreibt man nur die beiden letzten `rdf:Description`-Blöcke per `doc.appendXML()`; `pdfaid`, `dc`, `xmp` und `pdf` erzeugt pdfkit selbst (`xmp:ModifyDate` und `xmp:MetadataDate` allerdings nicht).

---

## 3. JavaScript/TypeScript-Optionen im Browser

Gemessen wurde mit `esbuild --bundle --platform=browser --minify` (Größen: minifiziert / gzip). „Bundelt" heißt: ohne Node-Builtins auflösbar. Versionen und Daten stammen aus der npm-Registry am 02.12.2026.

| Paket | Version, letzte Veröffentlichung | Lizenz | Bundelt für Browser | Größe | Befund |
|---|---|---|---|---|---|
| **pdfkit** | 0.21.0, 19.11.2026, sehr aktiv | MIT | **ja**, offizieller Browser-Build (`exports.default`) | 579 kB / 234 kB (mit Testcode) | PDF/A-1/2/3 a/b eingebaut, sRGB-ICC im Browser-Build enthalten, `doc.file()` mit `relationship`, `type`, Daten; `doc.appendXML()` für das fx-Schema. **Im Browser-Bundle ausgeführt, Ausgabe strukturell vollständig.** |
| **@cantoo/pdf-lib** | 2.11.1, 15.09.2026, aktiv | MIT | **ja** | 958 kB / 407 kB (mit `@cantoo/fontkit`) | Neu: `convertToPDFA()` und **`embedFacturX()`** (schreibt `/ID`, OutputIntent, XMP inkl. fx-Schema, Anhang). **Im Browser-Bundle ausgeführt, Ausgabe strukturell vollständig.** Mit dem alten `@pdf-lib/fontkit` stürzt das Font-Subsetting ab; `@cantoo/fontkit` verwenden. |
| pdf-lib (Hopding) | 1.17.1, zuletzt 2021/2022, **unbetreut** | MIT | ja | 520 kB / 211 kB | Experiment: Ausgabe hat **kein `/ID`, keinen OutputIntent, kein XMP**. Alles müsste von Hand über Low-Level-Objekte ergänzt werden. Nicht nehmen. |
| @pdfme/pdf-lib | 6.2.8, 02.12.2026 | MIT | (nicht getestet) | – | Interner Fork für pdfme, keine PDF/A-Funktionen bekannt. Kein Vorteil gegenüber @cantoo. |
| pdfmake | 0.3.15, 20.11.2026 | MIT | ja | 853 kB / 323 kB | Baut auf pdfkit auf und reicht `subset` und Anhänge durch ([Doku](https://mintlify.wiki/bpampuch/pdfmake/advanced/pdf-a)). Sinnvoll, wenn man deklarative Tabellenlayouts will; der Zugriff auf `appendXML` ist indirekter. Nicht ausgeführt. |
| jsPDF | 4.2.1, 17.03.2026 | MIT | ja | 803 kB / 249 kB | Kein PDF/A, kein OutputIntent, keine Associated Files. Ungeeignet. |
| @libpdf/core | 0.5.3, 16.10.2026 | MIT | ja | 999 kB / 266 kB | Jung, Schwerpunkt Signaturen; keine PDF/A-Erzeugung geprüft. Beobachten, nicht einsetzen. |
| **@e-invoice-eu/core** (gflohr) | 3.4.4, 16.11.2026, aktiv | WTFPL | ESM-Import **scheitert** an `child_process`/`fs`/`path`; es gibt aber ein eigenes UMD-Browser-Bundle | 1,6 MB / 543 kB | Erzeugt UBL, CII, XRechnung und Factur-X aller Profile aus einem JSON-Modell, nutzt intern @cantoo/pdf-lib. PDF-Erzeugung aus Tabellen ruft LibreOffice auf und wirft im Browser. Laufzeit im Browser nicht getestet. Als Referenz für Datenmodell und Mapping sehr gut, als Abhängigkeit zu schwer. |
| @stafyniaksacha/facturx | 0.6.1, 28.08.2026 | MIT | **nein** (`node:fs`, `node:os`, libxml2-wasm, saxon-js) | – | Factur-X 1.09, XSD- und Schematron-Prüfung. **Hervorragend als Entwicklungs-/CI-Werkzeug**: damit wurden die XML-Beispiele hier geprüft. |
| node-zugferd | „latest" 0.1.1-beta.1 (2025), Beta 1.0.0-beta.2 vom 01.12.2026 | MIT | **nein** (`crypto`) | – | Bringt Factur-X-1.07.3-XSDs mit; setzt auf pdf-lib; README verlangt ein bereits PDF/A-taugliches PDF. |
| zugferd-generator | 2.1.0, 17.10.2026 | MIT | **nein** (`require('crypto')`) | – | Kleiner CII-Generator plus pdf-lib-Einbettung; README: Quell-PDF muss selbst PDF/A-tauglich sein. Als Lesebeispiel brauchbar. |
| factur-x (npm) | 0.0.2, 2024 | MIT | – | – | Verwaist. |

Zur Frage „besteht die Ausgabe veraPDF/Mustang laut Issues": Ich konnte die GitHub-Issue-Seiten nicht abrufen (GitHub-HTML war gesperrt, nur Rohdateien). Belegt ist aus dem [pdfkit-Changelog](https://raw.githubusercontent.com/foliojs/pdfkit/master/CHANGELOG.md): PDF/A-1/2/3 seit 2023, später „Fix PDF/A3 compliance of attachments" und „Fix CIDSet generation only for PDF/A1 subset", 2026 ein veraPDF-bezogener Fix für PDF/UA. Das spricht für gepflegte PDF/A-Unterstützung, ersetzt aber keine eigene Prüfung.

### Zuverlässigste Route clientseitig

**pdfkit direkt.** Gründe: PDF/A ist Teil der Bibliothek und nicht nachträglich aufgesetzt; das Dokument wird in einem Durchgang erzeugt (keine zweite Bearbeitungsstufe, die PDF/A-Eigenschaften wieder zerstören kann); kleinstes Bundle; aktives Projekt mit Browser-Build.

Was beim Experiment auffiel und im Code zu beachten ist:

1. Im Browser-Build sind keine Standardschriften registriert. Ohne `font: null` im Konstruktor bricht pdfkit ab mit „Standard font "Helvetica" is not registered". Also `new PDFDocument({ font: null, … })` und danach nur eigene TTF/OTF per `registerFont(name, Uint8Array)`. Das ist für PDF/A ohnehin nötig.
2. `subset: 'PDF/A-3b'` und `pdfVersion: '1.7'` setzen; `tagged` ist für 3b nicht nötig.
3. Anhang: `doc.file(xmlBytes, { name: 'factur-x.xml', type: 'text/xml', relationship: 'Alternative', description: …, creationDate, modifiedDate })`. Ohne `modifiedDate` fehlt `Params/ModDate` bei In-Memory-Daten.
4. `doc.appendXML(…)` mit Extension-Schema und `fx:`-Block **vor** `doc.end()`.
5. pdfkit schreibt in `/EF` nur `/F` (kein `/UF`-Verweis). Für PDF/A reicht das; falls ein Prüfer es bemängelt, ist das die Stelle.
6. Ausgabe über `pdfkit/output` (`toBytes`, `toBlob`), keine Node-Streams nötig.

Wer lieber mit einer Zeichen-API auf Seitenebene arbeitet, nimmt `@cantoo/pdf-lib` + `@cantoo/fontkit` und `embedFacturX(doc, xml, { conformanceLevel: 'EN 16931' })`. Die Funktion ist erst wenige Monate alt (2.9–2.11, Herbst 2026), deshalb zweite Wahl.

Die XML sollte die App **selbst** serialisieren (ca. 300–400 Zeilen TypeScript, siehe Abschnitt 4). Die fertigen Generatoren laufen nicht im Browser oder sind zu groß, und die Reihenfolge- und Rundungsregeln will man ohnehin unter eigener Testabdeckung haben.

---

## 4. Referenzimplementierungen, Datenmodell, CII-Skelett

### 4.1 Was die Referenzen tun

(Aus Fachwissen über die Projekte; in dieser Sitzung wurde nur Mustang im Quelltext gelesen.)

| Projekt | Ansatz | Was man übernehmen sollte |
|---|---|---|
| **Mustangproject** (Java, Apache-2.0) | Fachliches Modell `Invoice`/`Item`/`TradeParty`/`Product`, daraus CII über `ZUGFeRD2PullProvider`; Summen berechnet ein eigener `TransactionCalculator` zentral; Validator kombiniert veraPDF, XSD, Schematron und eigene XMP-Prüfungen | Trennung „fachliches Modell → Rechner → Serializer"; Summen nie aus der Oberfläche übernehmen, sondern immer neu rechnen. Mustang lässt bei `#SKONTO#` und AFRelationship sinnvolle Defaults erkennen. |
| **factur-x** (Python, Akretion) | Bettet fertige XML in ein fertiges PDF ein, schreibt XMP und Filespec, prüft XML gegen XSD. Erzeugt **kein** PDF/A, sondern setzt es voraus; Standard-AFRelationship ist `data`. | XMP-Vorlage und Filespec-Aufbau; als Warnung: Einbettung allein macht kein PDF/A. |
| **horstoeko/zugferd** (PHP) | Fluent-Builder nahe an den CII-Elementen, alle Profile, PDF-Merger auf FPDF/FPDI-Basis mit ICC und XMP; Standard-AFRelationship `Data`. | Vollständigste Abbildung BT → CII-Pfad; gute Vorlage für Feldnamen. |
| **gflohr/e-invoice-eu** | Internes JSON-Format, das eng an UBL angelehnt ist, mit JSON-Schema (ajv) validiert; daraus UBL, CII, XRechnung, Factur-X | JSON-Schema-validiertes Zwischenmodell; ein Modell, mehrere Syntaxen. |
| Invoice Ninja | Nutzt horstoeko/zugferd bzw. eine eigene E-Invoice-Schicht; im Forum dokumentierte Fehler bei Kleinunternehmern: Kategorie Z statt E (BR-Z-01), Bemessungsgrundlage 0 (BR-E-08), ungültiger VATEX-Code (BR-CL-22) ([Forum](https://forum.invoiceninja.com/t/e-invoice-xrechnung-de-invalid-vat-category-exemption-config-for-small-business-kleinunternehmer/22279)) | Genau diese drei Fehler als Testfälle. |
| Odoo, Kivitendo, InvoicePlane | Odoo rendert CII über Templates und bettet per eigener PDF-Schicht ein; Kivitendo nutzt Perl-Module plus LaTeX-PDF/A; InvoicePlane nutzt mPDF mit ZUGFeRD-Anhang | Kein direkt übertragbarer Code. |
| Browser-only/local-first | Ich habe kein ausgereiftes, rein clientseitiges Open-Source-Projekt mit nachweislich veraPDF-sauberem ZUGFeRD gefunden; `zugferd-generator` kommt dem am nächsten, braucht aber Node-`crypto`. | – |

### 4.2 Minimale Business Terms für eine Dienstleistungsrechnung

„XR" = von XRechnung 3.0 zusätzlich verlangt; immer mitbefüllen. Zuordnung der Pflichtangaben nach der [KoSIT/FeRD-Zuordnungstabelle](https://xeinkauf.de/xrechnung/ustg).

| BT | Bedeutung | CII-Pfad (gekürzt) | Hinweis |
|---|---|---|---|
| BT-24 | Spezifikationskennung | `ExchangedDocumentContext/GuidelineSpecified…/ID` | Pflicht |
| BT-23 | Geschäftsprozess | `…/BusinessProcessSpecified…/ID` | optional; für XR `urn:fdc:peppol.eu:2017:poacc:billing:01:1.0` |
| BT-1 | Rechnungsnummer | `ExchangedDocument/ID` | § 14 Abs. 4 Nr. 4 |
| BT-3 | Rechnungsart | `ExchangedDocument/TypeCode` | 380, 326, 381, 384 … |
| BT-2 | Rechnungsdatum | `ExchangedDocument/IssueDateTime` | Format 102 |
| BT-22 | Bemerkung | `ExchangedDocument/IncludedNote/Content` | Freitext, Pflichthinweise |
| BT-10 | Käuferreferenz | `HeaderTradeAgreement/BuyerReference` | XR: Pflicht (BR-DE-15), Leitweg-ID bei Behörden |
| BT-27 | Verkäufername | `SellerTradeParty/Name` | Pflicht |
| BT-29 / BT-30 / BT-31 | Verkäuferkennung, Registernummer, USt-IdNr. | `SellerTradeParty/ID`, `…/SpecifiedLegalOrganization/ID`, `…/SpecifiedTaxRegistration/ID[@schemeID='VA']` | **Mindestens eines nötig (BR-CO-26)** |
| BT-32 | Steuernummer | `…/SpecifiedTaxRegistration/ID[@schemeID='FC']` | Alternative zu BT-31 für § 14 Abs. 4 Nr. 2 |
| BT-35, 37, 38, 40 | Straße, Ort, PLZ, Land Verkäufer | `SellerTradeParty/PostalTradeAddress` | Land Pflicht; XR: Ort und PLZ Pflicht |
| BT-41, 42, 43 | Kontakt Name, Telefon, E-Mail | `SellerTradeParty/DefinedTradeContact` | XR: Pflicht (BR-DE-5/6/7) |
| BT-34 | Elektronische Adresse Verkäufer | `SellerTradeParty/URIUniversalCommunication/URIID[@schemeID='EM']` | XR 3.0: Pflicht (aus Fachwissen) |
| BT-44 | Käufername | `BuyerTradeParty/Name` | Pflicht |
| BT-50, 52, 53, 55 | Adresse Käufer | `BuyerTradeParty/PostalTradeAddress` | Land Pflicht; XR: Ort und PLZ |
| BT-49 | Elektronische Adresse Käufer | `BuyerTradeParty/URIUniversalCommunication/URIID` | XR 3.0: Pflicht |
| BT-48 | USt-IdNr. Käufer | `BuyerTradeParty/SpecifiedTaxRegistration/ID[@schemeID='VA']` | Pflicht bei Reverse Charge |
| BT-12 / BT-11 | Vertrag / Projekt | `ContractReferencedDocument`, `SpecifiedProcuringProject` | optional, für Architekten nützlich |
| BT-72 oder BT-73/74 | Leistungsdatum oder -zeitraum | `HeaderTradeDelivery/ActualDeliverySupplyChainEvent` bzw. `BillingSpecifiedPeriod` | § 14 Abs. 4 Nr. 6 |
| BT-5 | Währung | `InvoiceCurrencyCode` | Pflicht |
| BT-81 | Zahlungsart | `SpecifiedTradeSettlementPaymentMeans/TypeCode` | XR: BG-16 Pflicht (BR-DE-1) |
| BT-84 (+85, 86) | IBAN, Kontoinhaber, BIC | `PayeePartyCreditorFinancialAccount/IBANID` … | Pflicht bei 30/58 (BR-61, BR-DE-23-a) |
| BT-83 | Verwendungszweck | `PaymentReference` | optional |
| BT-20 / BT-9 | Zahlungsbedingungen / Fälligkeit | `SpecifiedTradePaymentTerms/Description`, `DueDateDateTime` | eines davon nötig, wenn BT-115 > 0 (BR-CO-25) |
| BT-116, 117, 118, 119 | Steueraufschlüsselung | `ApplicableTradeTax` (Kopf) | mind. eine Gruppe (BR-CO-18); XR: Satz Pflicht (BR-DE-14) |
| BT-120 / BT-121 | Befreiungsgrund Text / Code | `ExemptionReason`, `ExemptionReasonCode` | Pflicht bei E, AE, O |
| BT-106, 109, 110, 112, 115 | Summen | `…HeaderMonetarySummation` | Pflicht |
| BT-107, 108, 113, 114 | Abzüge, Zuschläge, Vorauszahlung, Rundung | dito | bei Bedarf |
| BT-126 | Positionsnummer | `AssociatedDocumentLineDocument/LineID` | Pflicht |
| BT-153 (+154) | Bezeichnung (Beschreibung) | `SpecifiedTradeProduct/Name`, `Description` | Pflicht |
| BT-129, 130 | Menge, Einheit | `BilledQuantity[@unitCode]` | Pflicht |
| BT-146 | Nettoeinzelpreis | `NetPriceProductTradePrice/ChargeAmount` | Pflicht, nicht negativ |
| BT-151, 152 | Steuerkategorie, -satz der Position | `SpecifiedLineTradeSettlement/ApplicableTradeTax` | Pflicht (BR-CO-04) |
| BT-131 | Positionsnettobetrag | `…LineMonetarySummation/LineTotalAmount` | Pflicht, max. 2 Dezimalen |
| BT-25, 26 | Vorherige Rechnung | `InvoiceReferencedDocument` | bei 384/381 und Schlussrechnung |

### 4.3 CII-Skelett für EN 16931 (geprüft)

Die Datei liegt unter `/tmp/claude-0/-home-user/45cf911d-2285-508a-a49d-c8dcff77e0cb/scratchpad/exp-zugferd/src/sample-en16931.xml` und ist gegen XSD (Factur-X 1.07.3 und 1.09) und EN-16931-Schematron gültig. CII ist reihenfolgesensitiv (`xs:sequence`); die Reihenfolge unten ist die des Schemas.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice
    xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"
    xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"
    xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"
    xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:BusinessProcessSpecifiedDocumentContextParameter>
      <ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID>
    </ram:BusinessProcessSpecifiedDocumentContextParameter>
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>urn:cen.eu:en16931:2017</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>RE-2026-0001</ram:ID>
    <ram:TypeCode>380</ram:TypeCode>
    <ram:IssueDateTime>
      <udt:DateTimeString format="102">20261202</udt:DateTimeString>
    </ram:IssueDateTime>
    <ram:IncludedNote>
      <ram:Content>Leistungen gemäß Architektenvertrag vom 12.01.2026, Objekt: Neubau EFH Musterweg 3.</ram:Content>
    </ram:IncludedNote>
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
    <!-- Positionen stehen VOR den Kopfblöcken -->
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>1</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:Name>Honorar Leistungsphase 3 (Entwurfsplanung)</ram:Name>
        <ram:Description>Pauschalhonorar gemäß Vertrag, LPH 3 zu 100 % erbracht</ram:Description>
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>6000.00</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="LS">1</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>S</ram:CategoryCode>
          <ram:RateApplicablePercent>19</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>6000.00</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>2</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:Name>Besondere Leistung: Bauherrenberatung nach Zeitaufwand</ram:Name>
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>95.00</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="HUR">7.5</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>S</ram:CategoryCode>
          <ram:RateApplicablePercent>19</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>712.50</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>
    <ram:ApplicableHeaderTradeAgreement>
      <ram:BuyerReference>Projekt 2026-07</ram:BuyerReference>
      <ram:SellerTradeParty>
        <!-- optional davor: <ram:ID> (BT-29) -->
        <ram:Name>Architekturbüro Erika Muster</ram:Name>
        <ram:DefinedTradeContact>
          <ram:PersonName>Erika Muster</ram:PersonName>
          <ram:TelephoneUniversalCommunication>
            <ram:CompleteNumber>+49 30 1234567</ram:CompleteNumber>
          </ram:TelephoneUniversalCommunication>
          <ram:EmailURIUniversalCommunication>
            <ram:URIID>buero@muster-architektur.example</ram:URIID>
          </ram:EmailURIUniversalCommunication>
        </ram:DefinedTradeContact>
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>10115</ram:PostcodeCode>
          <ram:LineOne>Musterstraße 1</ram:LineOne>
          <ram:CityName>Berlin</ram:CityName>
          <ram:CountryID>DE</ram:CountryID>
        </ram:PostalTradeAddress>
        <ram:URIUniversalCommunication>
          <ram:URIID schemeID="EM">buero@muster-architektur.example</ram:URIID>
        </ram:URIUniversalCommunication>
        <ram:SpecifiedTaxRegistration>
          <ram:ID schemeID="VA">DE123456789</ram:ID>
        </ram:SpecifiedTaxRegistration>
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:Name>Bauherr GmbH</ram:Name>
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>20095</ram:PostcodeCode>
          <ram:LineOne>Beispielallee 5</ram:LineOne>
          <ram:CityName>Hamburg</ram:CityName>
          <ram:CountryID>DE</ram:CountryID>
        </ram:PostalTradeAddress>
        <ram:URIUniversalCommunication>
          <ram:URIID schemeID="EM">rechnung@bauherr.example</ram:URIID>
        </ram:URIUniversalCommunication>
      </ram:BuyerTradeParty>
      <ram:ContractReferencedDocument>
        <ram:IssuerAssignedID>AV-2026-01</ram:IssuerAssignedID>
      </ram:ContractReferencedDocument>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery>
      <ram:ActualDeliverySupplyChainEvent>
        <ram:OccurrenceDateTime>
          <udt:DateTimeString format="102">20261130</udt:DateTimeString>
        </ram:OccurrenceDateTime>
      </ram:ActualDeliverySupplyChainEvent>
    </ram:ApplicableHeaderTradeDelivery>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:PaymentReference>RE-2026-0001</ram:PaymentReference>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>58</ram:TypeCode>
        <ram:PayeePartyCreditorFinancialAccount>
          <ram:IBANID>DE02120300000000202051</ram:IBANID>
          <ram:AccountName>Erika Muster</ram:AccountName>
        </ram:PayeePartyCreditorFinancialAccount>
      </ram:SpecifiedTradeSettlementPaymentMeans>
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>1275.38</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>
        <!-- hier bei E/AE/O: <ram:ExemptionReason> -->
        <ram:BasisAmount>6712.50</ram:BasisAmount>
        <ram:CategoryCode>S</ram:CategoryCode>
        <!-- hier bei Bedarf: <ram:ExemptionReasonCode> -->
        <ram:RateApplicablePercent>19</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>
      <ram:BillingSpecifiedPeriod>
        <ram:StartDateTime>
          <udt:DateTimeString format="102">20261001</udt:DateTimeString>
        </ram:StartDateTime>
        <ram:EndDateTime>
          <udt:DateTimeString format="102">20261130</udt:DateTimeString>
        </ram:EndDateTime>
      </ram:BillingSpecifiedPeriod>
      <!-- hier: <ram:SpecifiedTradeAllowanceCharge> (Kopf-Zu-/Abschläge) -->
      <ram:SpecifiedTradePaymentTerms>
        <ram:Description>Zahlbar innerhalb von 14 Tagen ohne Abzug.</ram:Description>
        <ram:DueDateDateTime>
          <udt:DateTimeString format="102">20261216</udt:DateTimeString>
        </ram:DueDateDateTime>
      </ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>6712.50</ram:LineTotalAmount>
        <!-- <ram:ChargeTotalAmount>, dann <ram:AllowanceTotalAmount> -->
        <ram:TaxBasisTotalAmount>6712.50</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">1275.38</ram:TaxTotalAmount>
        <!-- <ram:RoundingAmount> -->
        <ram:GrandTotalAmount>7987.88</ram:GrandTotalAmount>
        <ram:TotalPrepaidAmount>0.00</ram:TotalPrepaidAmount>
        <ram:DuePayableAmount>7987.88</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
      <!-- hier: <ram:InvoiceReferencedDocument> (BG-3), 0..n -->
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
```

**Reihenfolgen zum Nachschlagen:**

- `SupplyChainTradeTransaction`: `IncludedSupplyChainTradeLineItem*` → `ApplicableHeaderTradeAgreement` → `ApplicableHeaderTradeDelivery` (immer vorhanden, notfalls leer) → `ApplicableHeaderTradeSettlement`.
- `TradeParty`: `ID` → `GlobalID` → `Name` → `Description` → `SpecifiedLegalOrganization` → `DefinedTradeContact` → `PostalTradeAddress` → `URIUniversalCommunication` → `SpecifiedTaxRegistration*`.
- `PostalTradeAddress`: `PostcodeCode` → `LineOne` → `LineTwo` → `LineThree` → `CityName` → `CountryID` → `CountrySubDivisionName`.
- `HeaderTradeAgreement`: `BuyerReference` → `SellerTradeParty` → `BuyerTradeParty` → `SellerTaxRepresentativeTradeParty` → `SellerOrderReferencedDocument` → `BuyerOrderReferencedDocument` → `ContractReferencedDocument` → `AdditionalReferencedDocument*` → `SpecifiedProcuringProject`.
- `HeaderTradeSettlement`: `CreditorReferenceID` → `PaymentReference` → `TaxCurrencyCode` → `InvoiceCurrencyCode` → `PayeeTradeParty` → `SpecifiedTradeSettlementPaymentMeans*` → `ApplicableTradeTax+` → `BillingSpecifiedPeriod` → `SpecifiedTradeAllowanceCharge*` → `SpecifiedTradePaymentTerms` → `SpecifiedTradeSettlementHeaderMonetarySummation` → `InvoiceReferencedDocument*` → `ReceivableSpecifiedTradeAccountingAccount`.
- `ApplicableTradeTax` (Kopf): `CalculatedAmount` → `TypeCode` → `ExemptionReason` → `BasisAmount` → `CategoryCode` → `ExemptionReasonCode` → `DueDateTypeCode` → `RateApplicablePercent`.
- `SpecifiedTradeAllowanceCharge`: `ChargeIndicator/udt:Indicator` → `CalculationPercent` → `BasisAmount` → `ActualAmount` → `ReasonCode` → `Reason` → `CategoryTradeTax` (`TypeCode`, `CategoryCode`, `RateApplicablePercent`).
- Position: `AssociatedDocumentLineDocument` → `SpecifiedTradeProduct` → `SpecifiedLineTradeAgreement` → `SpecifiedLineTradeDelivery` → `SpecifiedLineTradeSettlement` (`ApplicableTradeTax` → `BillingSpecifiedPeriod` → `SpecifiedTradeAllowanceCharge*` → `SpecifiedTradeSettlementLineMonetarySummation`).

Weitere Formalien: leere Elemente weglassen statt leer schreiben (ZUGFeRD 2.5 meldet sie); Datum immer `format="102"` und `JJJJMMTT` (KoSIT erzwingt das seit Schematron 2.6.0 über BR-TMP-7); Beträge mit Punkt als Dezimaltrenner, ohne Tausendertrennung.

### 4.4 Codes

**Einheiten (UN/ECE Rec. 20/21):** `HUR` Stunde, `DAY` Tag, `C62` Stück/Einheit, `LS` Pauschale, `MTK` m², `MTR` m, `KMT` km, `MON` Monat, `H87` Stück, `P1` Prozent.

**Steuerkategorien (UNCL 5305):**

| Code | Bedeutung | Satz | Befreiungsgrund | Besonderheit |
|---|---|---|---|---|
| `S` | Regelsteuersatz / ermäßigt | 19 oder 7 | keiner erlaubt | BT-31/32 nötig |
| `E` | steuerfrei | 0 | Text oder Code Pflicht (BR-E-10) | BT-31, BT-32 oder BT-63 nötig (BR-E-02) |
| `AE` | Reverse Charge | 0 | Pflicht, `VATEX-EU-AE` und/oder „Steuerschuldnerschaft des Leistungsempfängers" (BR-AE-10) | zusätzlich Käufer-USt-IdNr. BT-48 (BR-AE-02) |
| `Z` | Nullsatz | 0 | **verboten** (BR-Z-10) | in Deutschland praktisch nur Photovoltaik nach § 12 Abs. 3 UStG |
| `O` | nicht steuerbar | kein Satz in der Position (BR-O-05) | Pflicht, `VATEX-EU-O` (BR-O-10) | **keine** USt-IdNr. von Verkäufer/Käufer erlaubt (BR-O-02), keine andere Kategorie daneben (BR-O-11) |
| `K`, `G` | innergemeinschaftliche Lieferung, Ausfuhr | 0 | `VATEX-EU-IC`, `VATEX-EU-G` | für Architektenleistungen kaum relevant |

Die VATEX-Liste der KoSIT (Version 3, gültig ab 15.11.2025, Basis EU-Liste 8.0) enthält **keine** `VATEX-DE-*`-Codes und keinen Kleinunternehmer-Code ([Übersicht](https://verax-check.de/de/lexikon/cl/cef-vatex-code-list-vatex-vat-exemption-reason-codes)). Der in einem Forum genannte Code `VATEX-DE-509` ist dort nicht belegt; nicht verwenden.

**Zahlungsarten (UNCL 4461):** `58` SEPA-Überweisung, `30` Überweisung (nicht SEPA), `59` SEPA-Lastschrift, `10` bar, `48` Karte, `57` Dauerauftrag, `1` nicht definiert. Bei 30/58 ist die IBAN Pflicht (BR-61; XRechnung BR-DE-23-a).

**Rechnungsarten (UNTDID 1001):** siehe Abschnitt 5.4.

### 4.5 Rechen- und Rundungsregeln

Wortlaut aus dem offiziellen [CEN-Schematron](https://raw.githubusercontent.com/ConnectingEurope/eInvoicing-EN16931/master/cii/schematron/abstract/EN16931-CII-model.sch):

| Regel | Inhalt |
|---|---|
| BR-CO-10 | BT-106 = Σ BT-131 (Positionsnettobeträge) |
| BR-CO-11 | BT-107 = Σ BT-92 (Abzüge auf Dokumentebene) |
| BR-CO-12 | BT-108 = Σ BT-99 (Zuschläge auf Dokumentebene) |
| BR-CO-13 | BT-109 = Σ BT-131 − BT-107 + BT-108 |
| BR-CO-14 | BT-110 = Σ BT-117 |
| BR-CO-15 | BT-112 = BT-109 + BT-110 |
| BR-CO-16 | BT-115 = BT-112 − BT-113 + BT-114 |
| BR-CO-17 | BT-117 = BT-116 × (BT-119 / 100), auf zwei Dezimalen gerundet |
| BR-S-08 (analog E, AE, …) | BT-116 je Kategorie und Satz = Σ Positionsnetto + Zuschläge − Abzüge dieser Kategorie/dieses Satzes |
| BR-DEC-xx | Höchstens 2 Dezimalen für alle Summen-, Steuer-, Zu-/Abschlags- und Positionsnettobeträge (z. B. BR-DEC-19 BT-116, BR-DEC-20 BT-117, BR-DEC-23 BT-131). Einzelpreis (BT-146) und Menge dürfen mehr Stellen haben. |

Rechenweg für die App:

1. Positionsnetto = runde2(Menge × Einzelpreis ÷ Preisbasismenge) − Positionsrabatte + Positionszuschläge.
2. Je Gruppe (Kategorie, Satz): Bemessungsgrundlage = Σ Positionsnetto + Kopfzuschläge − Kopfabzüge der Gruppe.
3. Steuer je Gruppe = runde2(Bemessungsgrundlage × Satz ÷ 100). **Die Steuer wird auf der Gruppensumme gerechnet, nicht je Position summiert.**
4. Gesamtsteuer = Σ Gruppensteuern; Brutto = Netto + Steuer; Zahlbetrag = Brutto − Vorauszahlungen + Rundung.
5. Kaufmännisch runden (halbe Cent weg von null). **Nicht mit Gleitkommazahlen rechnen:** `Math.round(1.005 * 100) / 100` ergibt in JavaScript `1`, nicht `1.01`. Intern mit ganzzahligen Cent oder einer Dezimalbibliothek arbeiten; Mengen und Preise als Dezimalstrings führen.
6. Das sichtbare PDF muss dieselben Zahlen zeigen wie die XML (ein Rechner, zwei Ausgaben).

---

## 5. Fachliche Anforderungen: Rechnungen und Angebote einer Architektin

### 5.1 Pflichtangaben nach § 14 Abs. 4 UStG und ihre Felder

Nach der [Zuordnungstabelle von KoSIT/FeRD](https://xeinkauf.de/xrechnung/ustg) (Stand 25./28.07.2025):

| Nr. | Pflichtangabe | Feld |
|---|---|---|
| 1 | Name und Anschrift von Leistendem und Empfänger | BG-4/BG-5, BG-7/BG-8 |
| 2 | Steuernummer oder USt-IdNr. | BT-32 oder BT-31 |
| 3 | Ausstellungsdatum | BT-2 |
| 4 | Fortlaufende, einmalige Rechnungsnummer | BT-1 |
| 5 | Menge und Art der Leistung | BG-25 (BT-129), BG-31 (BT-153/154) |
| 6 | Leistungszeitpunkt | BT-72 oder BG-14 (Zeitraum; ein Monat = erster bis letzter Tag) oder BG-26 je Position |
| 7 | Entgelt nach Steuersätzen, vereinbarte Entgeltminderungen | BG-22/BG-23; Skonto und Rabattvereinbarung in BT-20 |
| 8 | Steuersatz, Steuerbetrag, Hinweis auf Befreiung | BT-118/119, BT-117/110; BT-120/121 |
| 9 | Hinweis auf Aufbewahrungspflicht des Empfängers (§ 14b Abs. 1 S. 5) | BG-1 (BT-22) |
| 10 | „Gutschrift" bei Abrechnung durch den Empfänger | BT-3 und BG-1 |
| § 14 Abs. 5 S. 2 | Absetzung von Anzahlungen in der Endrechnung | BG-1, BT-113, BT-115, ggf. Anhang (BG-24) |
| § 14a Abs. 5 | „Steuerschuldnerschaft des Leistungsempfängers" | BT-120 (+ BT-121) |

Besonderheit für Architekten: Leistungen im Zusammenhang mit einem Grundstück lösen auch gegenüber **Privatpersonen** eine Rechnungspflicht binnen sechs Monaten aus (§ 14 Abs. 2 Nr. 1 UStG), und die Rechnung muss den Hinweis enthalten, dass der private Empfänger sie zwei Jahre aufbewahren muss (Nr. 9). Die App sollte dafür einen Textbaustein für BT-22 haben. Eine E-Rechnungspflicht besteht gegenüber Privaten nicht. (Aus Fachwissen.)

### 5.2 Kleinunternehmer (§ 19 UStG)

- **Empfehlung: Kategorie `E`, Satz 0, BT-120 = „Kein Ausweis von Umsatzsteuer, da Kleinunternehmer gemäß § 19 UStG"** (oder gleichwertig „Steuerfreie Leistung – Steuerbefreiung für Kleinunternehmer gemäß § 19 UStG"), kein BT-121.
- **Begründung:** Seit 2025 ist § 19 UStG als Steuerbefreiung formuliert, und § 34a UStDV verlangt den Hinweis auf diese Befreiung; „steuerfrei" entspricht Kategorie E. `O` („nicht steuerbar") passt fachlich nicht und verbietet jede USt-IdNr. in der Rechnung (BR-O-02). `Z` ist falsch und führt zu BR-Z-Fehlern. Deutsche Softwareanbieter ordnen Kleinunternehmer ebenfalls E zu ([zugferdpro](https://www.zugferdpro.com/f-0-prozent-umsatzsteuer-in-der-e-rechnung-welche-kategorie-z-e-k-ae-g-oder-o/), [rechnung2e](https://www.rechnung2e.de/e-rechnung-felder/bt-118)).
- **Status dieser Aussage:** abgeleitet. Die offizielle Zuordnungstabelle und das BMF-Schreiben vom 15.10.2026 äußern sich zu Kleinunternehmern nicht. Im Experiment bestehen sowohl die E- als auch die O-Variante XSD und EN-16931-Schematron; der Validator entscheidet die Frage also nicht.
- **Im Experiment gefundene Falle:** Ein Kleinunternehmer ohne USt-IdNr., der nur die Steuernummer (BT-32) angibt, scheitert an **BR-CO-26** (es muss BT-29, BT-30 oder BT-31 vorhanden sein). Lösung: zusätzlich `SellerTradeParty/ID` (BT-29) füllen, z. B. mit der Steuernummer oder einer eigenen Kennung. Geprüfte Datei: `/tmp/claude-0/-home-user/45cf911d-2285-508a-a49d-c8dcff77e0cb/scratchpad/exp-zugferd/src/v-kleinunternehmer.xml`.
- Kleinunternehmer müssen keine E-Rechnungen ausstellen (§ 34a UStDV), aber empfangen können. Freiwillig ausgestellte E-Rechnungen sind zulässig.

### 5.3 Reverse Charge

Für Leistungen an Unternehmer im EU-Ausland (bei Architekten: Achtung, grundstücksbezogene Leistungen sind am Belegenheitsort steuerbar, § 3a Abs. 3 Nr. 1 UStG) und § 13b-Fälle: Kategorie `AE`, Satz 0, BT-120 „Steuerschuldnerschaft des Leistungsempfängers", BT-121 `VATEX-EU-AE`, USt-IdNr. beider Seiten (BT-31, BT-48). Geprüfte Datei: `/tmp/claude-0/-home-user/45cf911d-2285-508a-a49d-c8dcff77e0cb/scratchpad/exp-zugferd/src/v-reversecharge.xml`. Grenzüberschreitende Rechnungen fallen nicht unter die deutsche E-Rechnungspflicht, dürfen aber als ZUGFeRD gestellt werden.

### 5.4 HOAI: Leistungsphasen, Abschlags- und Schlussrechnung

(HOAI-Inhalte aus Fachwissen.)

- **Honorarstruktur:** Die HOAI 2021 gibt Orientierungswerte; das Honorar ist frei vereinbar. Abgerechnet wird üblicherweise nach Leistungsphasen 1–9 mit Prozentanteilen (Gebäude: 2, 7, 15, 3, 25, 10, 4, 32, 2 %), dazu besondere Leistungen nach Zeit oder pauschal.
- **Abbildung in Positionen:** je Leistungsphase eine Position. Zwei saubere Varianten: Einheit `LS`, Menge 1, Preis = Phasenhonorar; oder Menge = Leistungsstand als Bruchteil (z. B. 0,6) und Preis = volles Phasenhonorar. Die Bundesverwaltung empfiehlt, einen reduzierten Leistungsstand über die Menge (BT-129) abzubilden und **nicht** als Abschlag (BG-20/BG-27); die Berechnung kommt in die Positionsbemerkung BT-127 ([E-Rechnung Bund, Baurechnungen](https://e-rechnung-bund.de/en/faq_category/construction-invoices/)). Die Honorarermittlung (anrechenbare Kosten, Honorarzone, Satz) gehört in BT-154/BT-127 oder in einen eingebetteten Anhang (BMF 15.10.2026 Rn. 10–12).
- **Fälligkeit:** Schlusshonorar wird fällig mit Abnahme und prüffähiger Honorarschlussrechnung; Abschlagszahlungen für nachgewiesene Leistungen (§ 15 HOAI).
- **Nebenkosten (§ 14 HOAI):** pauschal oder auf Einzelnachweis. Sie sind Teil des Entgelts und teilen den Steuersatz der Hauptleistung. Empfehlung: als **eigene Position** (z. B. „Nebenkostenpauschale 5 % auf Honorar", Einheit `LS`), weil das für Empfänger am lesbarsten ist und ohne Zusatzlogik rechnet. Alternativ als Zuschlag auf Dokumentebene (BG-21) mit `CalculationPercent`, `BasisAmount`, `Reason` und Steuerkategorie; diese Variante ist im Experiment geprüft (`v-schlussrechnung.xml`). Echte durchlaufende Posten (im Namen und für Rechnung des Bauherrn verauslagte Gebühren) gehören nicht ins Entgelt.

**Rechnungsarten** (BR-CL-01 und BR-DE-17 aus den Schematron-Quellen gelesen):

| Code | Bedeutung | EN 16931 / ZUGFeRD | XRechnung 3.0 (BR-DE-17, nur Warnung) |
|---|---|---|---|
| 380 | Rechnung | ja | ja |
| 326 | Teilrechnung | ja | ja |
| 386 | Anzahlungs-/Vorauszahlungsrechnung | ja | **nicht in der Liste** (Warnung) |
| 381 | Gutschrift (Storno, kaufmännische Gutschrift) | ja | ja |
| 384 | Korrekturrechnung | ja | ja; BG-3 soll vorhanden sein (BR-DE-26) |
| 389 | Gutschrift im Abrechnungsverfahren (Self-billing) | ja | ja |
| 875 / 876 / 877 | Abschlagsrechnung Bau / Teilschlussrechnung Bau / Schlussrechnung Bau | ja | ja |

Die vollständige EN-16931-Liste für CII umfasst u. a. `71 80 81 82 83 84 130 202 203 204 211 261 262 295 296 308 325 326 380 381 383 384 385 386 387 388 389 390 393 394 395 396 420 456 457 458 527 575 623 633 751 780 875 876 877 935` ([CEN-Codeliste](https://raw.githubusercontent.com/ConnectingEurope/eInvoicing-EN16931/master/cii/schematron/codelist/EN16931-CII-codes.sch)).

**Empfehlung für die App:**

- Abschlagsrechnung: **326**; Schlussrechnung: **380** (optional 877, wenn der Empfänger Baurechnungscodes erwartet; 875–877 sind für Bauleistungen gedacht, für Planungsleistungen ist das nicht zwingend). 386 nur für echte Vorauszahlungen und nicht im Profil XRECHNUNG. Die Zuordnungstabelle nennt 386 für Anzahlungs- und 326 für Teilrechnungen.
- Storno: **381** mit positiven Beträgen und Verweis auf die Ursprungsrechnung in BG-3. Korrektur: **384** mit BG-3. Das BMF lässt den konkreten Typ ausdrücklich offen (Rn. 20–21), entscheidend ist die eindeutige Gesamtschau.
- Hinweis zur Zuordnungstabelle: Die automatische Zusammenfassung der Tabelle nannte für die „Gutschrift" nach § 14 Abs. 4 Nr. 10 den Code 381; im Normverständnis ist die Abrechnungsgutschrift 389. Vor Umsetzung im Original der Tabelle nachsehen (für diese App ohnehin kaum relevant).

**Schlussrechnung mit Abzug der Abschläge:**

- Umsatzsteuerlich müssen in der Endrechnung die vereinnahmten Teilentgelte **und die darauf entfallende Steuer** abgesetzt werden (§ 14 Abs. 5 S. 2 UStG), sonst droht Steuerschuld nach § 14c.
- **Variante A, vom BMF bis 30.06.2030 ausdrücklich toleriert (Rn. 3):** Positionen über die Gesamtleistung, Steuer auf den Gesamtbetrag, **BT-113 = Summe der erhaltenen Abschläge brutto**, BT-115 = Restbetrag; in **BT-22** je Abschlag Rechnungsnummer, Datum, Zahlungseingang, Netto, Steuer, Brutto. Zusätzlich die Abschlagsrechnungen als BG-3 (`InvoiceReferencedDocument`) referenzieren. Geprüfte Datei: `/tmp/claude-0/-home-user/45cf911d-2285-508a-a49d-c8dcff77e0cb/scratchpad/exp-zugferd/src/v-schlussrechnung.xml`.
- **Variante B (Rn. 4):** Absetzung in einem eingebetteten, unstrukturierten Anhang, auf den der strukturierte Teil verweist.
- Variante C (verbreitet, aber vom BMF nicht eigens genannt): Abschläge als negative Positionen, sodass BT-110 nur die Reststeuer zeigt. Das Kernmodell bildet Anzahlungen laut Zuordnungstabelle „noch nicht vollständig" ab; strukturierte Felder dafür gibt es nur in EXTENDED und künftig in EN 16931-1:2026.
- Empfehlung: Variante A implementieren, den BT-22-Text automatisch aus den verknüpften Abschlagsrechnungen erzeugen.

### 5.5 Skonto und Zahlungsbedingungen

- EN 16931 kennt nur Freitext in BT-20 plus Fälligkeitsdatum BT-9. XRechnung definiert in BT-20 eine maschinenlesbare Zeile (BR-DE-18):
  `#SKONTO#TAGE=7#PROZENT=2.00#` bzw. mit viertem Segment `#BASISBETRAG=1000.00#`, wenn die Basis nicht BT-115 ist.
- Regex aus dem KoSIT-Schematron: `(^|\r?\n)#(SKONTO)#TAGE=([0-9]+#PROZENT=[0-9]+\.[0-9]{2})(#BASISBETRAG=-?[0-9]+\.[0-9]{2})?#$`.
- Regeln: Großbuchstaben, Punkt als Dezimaltrenner, genau zwei Nachkommastellen, je Angabe eine eigene Zeile mit Zeilenumbruch am Ende, kein zusätzlicher Leerraum ([Hinweisblatt Bund](https://www.e-rechnung-bund.de/wp-content/uploads/2023/04/Angabe-Skonto-Upload.pdf)).
- Die Regel prüft nur Zeilen, die mit `#` beginnen; normaler Text in weiteren Zeilen ist möglich (so im geprüften Beispiel, dort allerdings nur gegen EN 16931 geprüft, nicht gegen KoSIT). Mustang 2.27 überspringt unlesbare `#SKONTO#`-Zeilen beim Import.
- Die Syntax auch im Profil EN 16931 verwenden; viele Empfängersysteme lesen sie. Strukturierte Skonto-Felder kommen erst mit EXTENDED bzw. XRechnung 4.0.

### 5.6 Rechnungsnummern und GoBD

(Aus Fachwissen.)

- Die Nummer muss **einmalig** und fortlaufend sein; mehrere Nummernkreise sind erlaubt, strikte Lückenlosigkeit verlangt das Umsatzsteuerrecht nicht, Lücken sollten aber erklärbar sein. In der App: Nummer erst beim **Festschreiben** vergeben, nie für Entwürfe; Zähler je Nummernkreis transaktional in IndexedDB; keine Wiederverwendung nach Storno.
- **Unveränderbarkeit:** Eine ausgestellte Rechnung wird nicht mehr bearbeitet. Änderungen nur über Storno (381) oder Korrektur (384) mit Verweis. Technisch: die erzeugte Datei (PDF mit XML) als Blob byteidentisch speichern, SHA-256 und Zeitstempel ablegen, Datensatz sperren, Änderungsprotokoll führen.
- **Aufbewahrung:** Rechnungen acht Jahre; maßgeblich ist der strukturierte Teil, der unverändert aufzubewahren ist. Browserspeicher ist kein revisionssicheres Archiv: `navigator.storage.persist()` anfordern, einen Export aller festgeschriebenen Dateien anbieten (ZIP oder File System Access API) und die Nutzerin deutlich auf die Ablage in ihrem Archiv bzw. bei der Steuerberatung hinweisen.
- Eine kurze Verfahrensdokumentation (wie Nummern vergeben, Rechnungen festgeschrieben und exportiert werden) gehört zur GoBD-Konformität und lässt sich aus der App heraus als Text bereitstellen.

### 5.7 Angebote

Angebote sind keine Rechnungen im Sinne des § 14 UStG und fallen nicht unter die E-Rechnungspflicht. Ein normales PDF genügt; sinnvoll ist, denselben PDF/A-Pfad ohne XML-Anhang zu nutzen (dann PDF/A-2b oder 3b ohne `fx:`-Metadaten). Angebote brauchen einen eigenen Nummernkreis und dürfen nicht „Rechnung" heißen. Beim Umwandeln in eine Rechnung die Angebotsnummer z. B. in BT-12/BT-22 mitführen.

---

## 6. Abschließende Empfehlung

### 6.1 Stack

| Baustein | Wahl |
|---|---|
| PDF-Erzeugung | `pdfkit` 0.21 (Browser-Build), `subset: 'PDF/A-3b'`, `pdfVersion: '1.7'`, `font: null` |
| Schrift | Eine frei lizenzierte TTF-Familie (Regular/Bold, z. B. Inter, Source Sans, DejaVu) als Asset der PWA, per `registerFont` als `Uint8Array`; Einbettung muss lizenzrechtlich erlaubt sein (`fsType`) |
| XML | Eigener CII-Serializer in TypeScript: festes Modell → Rechner (Cent-Arithmetik) → geordnete Elementausgabe mit Escaping; ein Schalter für BT-24, Dateiname und XMP |
| Profile | Standard **EN 16931**; optional XRECHNUNG (hybrid) und reine XRechnung-CII-XML aus demselben Serializer |
| Tests (Entwicklung/CI, nicht im Bundle) | `@stafyniaksacha/facturx` `check({ schematron: true })` für schnelle XML-Prüfung; dazu Mustang, KoSIT-Validator und veraPDF des anderen Agenten |
| Ausweichroute | `@cantoo/pdf-lib` 2.11 + `@cantoo/fontkit` mit `embedFacturX()` |

Erweiterbar bleibt das, wenn das interne Modell die BT-Nummern als Leitlinie nimmt (Felder nach BT/BG benannt oder dokumentiert); UBL-XRechnung oder EN 16931-1:2026 sind dann nur zusätzliche Serializer.

### 6.2 Die 15 häufigsten Validierungsfehler und ihre Behebung

| # | Fehlerbild | Prüfer | Behebung |
|---|---|---|---|
| 1 | Schrift nicht eingebettet (Standard-Helvetica) | veraPDF 6.2.11.4.1 | Nur eigene TTF/OTF registrieren; in pdfkit `font: null` |
| 2 | OutputIntent oder ICC-Profil fehlt, oder DeviceCMYK verwendet | veraPDF 6.2.3/6.2.4.3 | `subset: 'PDF/A-3b'`; nur RGB/Grau-Farben und RGB-Bilder |
| 3 | XMP fehlt, `pdfaid` fehlt oder `part` ≠ 3 | veraPDF 6.6.4, Mustang „not a PDF/A-3" | PDF/A-Modus der Bibliothek nutzen, nicht nachträglich patchen |
| 4 | `fx:`-Eigenschaften ohne Extension-Schema-Block | veraPDF 6.6.2.3 | Vorlage aus 2.2 vollständig übernehmen (Name, valueType `Text`, category `external`, description) |
| 5 | `fx:ConformanceLevel` falsch geschrieben (`EN16931`, `COMFORT`, `BASIC_WL`) | Mustang „ConformanceLevel contains invalid value" | Exakt `EN 16931`, `BASIC WL`, `XRECHNUNG` …; Wert aus einer Konstante |
| 6 | Dateiname und `fx:DocumentFileName` stimmen nicht bzw. nicht `factur-x.xml`/`xrechnung.xml`; `fx:Version` ungültig | Mustang | Name, XMP-Wert und Filespec-`/F`/`/UF` aus derselben Konstante; Version `1.0` (bzw. `3.0` bei xrechnung.xml) |
| 7 | Anhang ohne MIME-Subtype, ohne `/AFRelationship`, nicht im Katalog-`/AF` oder ohne `/F`+`/UF` | veraPDF 6.8 | `doc.file(…, { type: 'text/xml', relationship: 'Alternative', name })`; `modifiedDate` setzen |
| 8 | Trailer-`/ID` fehlt, Datei verschlüsselt oder nachträglich neu gespeichert | veraPDF 6.1.3 | Kein Passwort, kein zweites Werkzeug nach der PDF/A-Erzeugung (kein „Optimieren") |
| 9 | BT-24 passt nicht zum XMP-Profil (z. B. XML = xrechnung-URN, XMP = `EN 16931`) | Mustang wählt falsches Regelwerk; keine direkte Prüfung | Beides aus einem Profilobjekt ableiten; eigener Test |
| 10 | Falsche Elementreihenfolge oder leere Elemente in CII | XSD-Fehler (cvc-complex-type), ZUGFeRD 2.5 Regel zu leeren Elementen | Serializer mit fester Reihenfolge (4.3); optionale Felder weglassen |
| 11 | Datumsformat nicht `format="102"`/`JJJJMMTT` | XSD, KoSIT BR-TMP-7 | Eine zentrale Datumsfunktion; lokale Datumskomponenten, nicht UTC-Verschiebung |
| 12 | Summen stimmen nicht um 1 Cent (BR-CO-10, 13, 14, 15, 16, 17; BR-S-08) | Mustang, KoSIT | Cent-Arithmetik; Steuer je Gruppe auf der Gruppensumme; Summen immer aus Positionen neu rechnen |
| 13 | Mehr als zwei Nachkommastellen oder Tausendertrennzeichen in Beträgen | BR-DEC-xx, XSD | Formatierung `toFixed`-frei aus Cent-Ganzzahlen; Preise/Mengen getrennt behandeln |
| 14 | Steuerbefreiung falsch: Kategorie Z bei Kleinunternehmer, Grund fehlt (BR-E-10, BR-AE-10), Grund bei S/Z vorhanden (BR-Z-10), ungültiger VATEX-Code (BR-CL-22), Verkäufer ohne Kennung (BR-CO-26), Käufer-USt-IdNr. fehlt bei AE (BR-AE-02) | Mustang, KoSIT | Regeln je Kategorie als Tabelle im Code (4.4); bei Kleinunternehmer ohne USt-IdNr. BT-29 setzen |
| 15 | XRechnung-Pflichtfelder fehlen: BT-10 (BR-DE-15), Kontakt Name/Telefon/E-Mail (BR-DE-5/6/7), Ort/PLZ (BR-DE-3/4/9), Zahlungsanweisung (BR-DE-1), IBAN bei 58 (BR-DE-23-a), Steuersatz (BR-DE-14), Skonto-Syntax (BR-DE-18), elektronische Adressen BT-34/BT-49 | KoSIT | Diese Felder in den Stammdaten zu Pflichtfeldern machen, unabhängig vom Profil; BT-10 notfalls mit Kunden- oder Projektnummer füllen |

Weitere Stolpersteine knapp außerhalb der Liste: Einheitencodes, die nicht in Rec. 20/21 stehen (`Std`, `h`, `Stk` statt `HUR`, `C62`); `TaxTotalAmount` ohne `currencyID`; negative Einzelpreise (BT-146 darf nicht negativ sein, stattdessen negative Menge); Rechnungsart 386 im Profil XRECHNUNG (Warnung); Links ohne Print-Flag oder Bilder mit `/Interpolate true`; Mustang-Rückgabecode allein auswerten statt jeden `<summary status>` im Bericht.

### 6.3 Offene Punkte für die Umsetzung

1. Die beiden erzeugten Test-PDFs mit veraPDF und Mustang prüfen: `/tmp/claude-0/-home-user/45cf911d-2285-508a-a49d-c8dcff77e0cb/scratchpad/exp-zugferd/out/pdfkit-zugferd.pdf` und `/tmp/claude-0/-home-user/45cf911d-2285-508a-a49d-c8dcff77e0cb/scratchpad/exp-zugferd/out/cantoo-zugferd.pdf`. Das ist der eine fehlende Nachweis für die Bibliotheksentscheidung.
2. `v-xrechnung.xml` (BT-24 = XRechnung-URN) mit dem KoSIT-Validator prüfen; das npm-Prüfwerkzeug kennt dieses Profil nicht.
3. Kleinunternehmer-Kategorie und die Wahl der Rechnungsarten für Abschlag/Schluss einmal mit der Steuerberatung der Architektin bestätigen.
4. FeRD hat für Herbst 2026 ein weiteres ZUGFeRD-Release angekündigt, XRechnung 4.0 folgt im Frühjahr 2027: Regelpakete versioniert einbinden und die Tests bei jedem Update neu laufen lassen.

## Quellen

- FeRD: [ZUGFeRD 2.5.2](https://www.ferd-net.de/en/downloads/publications/details/zugferd-252-english), [ZUGFeRD 2.5](https://www.ferd-net.de/publikationen-produkte/publikationen/detailseite/zugferd-25-english), [Pflichtangaben in E-Rechnungen](https://www.ferd-net.de/faqs/pflichtangaben-in-e-rechnungen)
- FNFE-MPE: [Pressemitteilung ZUGFeRD 2.5 / Factur-X 1.09](https://fnfe-mpe.org/wp-content/uploads/2026/06/2026-06-10_ZUGFeRD-2.5_Factur-X_1.09_Press_Release_DE.pdf), [Meldung 2.4 / 1.08](https://fnfe-mpe.org/wp-content/uploads/2025/12/2025-12-04_ZUGFeRD_2.4_Factur-X_1.08_Meldung_DE.pdf)
- Factur-X-Spezifikation 1.07.2 (deutsch): [PDF](https://easyfirma.net/wp-content/uploads/2024/12/1.-FACTUR-X-1.07.2-DE.pdf)
- KoSIT: [Zuordnungstabelle UStG ↔ EN 16931](https://xeinkauf.de/xrechnung/ustg), [Ankündigung dazu](https://xeinkauf.de/aktuelles/xrechnung/pflichtangaben-nach-ustg-en16931), [XRechnung-Schematron CHANGELOG](https://raw.githubusercontent.com/itplr-kosit/xrechnung-schematron/master/CHANGELOG.md), [XRechnung-CII-Schematron](https://raw.githubusercontent.com/itplr-kosit/xrechnung-schematron/master/src/validation/schematron/cii/XRechnung-CII-validation.sch), [common.sch](https://raw.githubusercontent.com/itplr-kosit/xrechnung-schematron/master/src/validation/schematron/common.sch)
- CEN/ConnectingEurope: [EN16931-CII-model.sch](https://raw.githubusercontent.com/ConnectingEurope/eInvoicing-EN16931/master/cii/schematron/abstract/EN16931-CII-model.sch), [EN16931-CII-codes.sch](https://raw.githubusercontent.com/ConnectingEurope/eInvoicing-EN16931/master/cii/schematron/codelist/EN16931-CII-codes.sch)
- BMF-Schreiben vom 15.10.2026: [PDF beim ZDH](https://www.zdh.de/fileadmin/Oeffentlich/Steuern_und_Finanzen/Themen/E-Rechnung/20261015_BMF-Schreiben_E-Rechnung_final.pdf)
- XRechnung 4.0: [cosinex-Blog](https://blog.cosinex.de/2026/09/16/xrechnung-4-0-vorabversion-en-16931/); Versionsübersicht: [Regelwerks-Register](https://kostenlose-erechnung.de/standards/)
- E-Rechnung Bund: [Skonto-Angabe](https://www.e-rechnung-bund.de/wp-content/uploads/2023/04/Angabe-Skonto-Upload.pdf), [Baurechnungen](https://e-rechnung-bund.de/en/faq_category/construction-invoices/)
- Mustang: [History](https://raw.githubusercontent.com/ZUGFeRD/mustangproject/master/History.md), [Profiles.java](https://raw.githubusercontent.com/ZUGFeRD/mustangproject/master/library/src/main/java/org/mustangproject/ZUGFeRD/Profiles.java), [PDFValidator.java](https://raw.githubusercontent.com/ZUGFeRD/mustangproject/master/validator/src/main/java/org/mustangproject/validator/PDFValidator.java)
- pdfkit: [CHANGELOG](https://raw.githubusercontent.com/foliojs/pdfkit/master/CHANGELOG.md); pdfmake: [PDF/A-Doku](https://mintlify.wiki/bpampuch/pdfmake/advanced/pdf-a)
- VATEX und Steuerkategorien: [VATEX-Liste](https://verax-check.de/de/lexikon/cl/cef-vatex-code-list-vatex-vat-exemption-reason-codes), [0 % Umsatzsteuer in der E-Rechnung](https://www.zugferdpro.com/f-0-prozent-umsatzsteuer-in-der-e-rechnung-welche-kategorie-z-e-k-ae-g-oder-o/), [BT-118](https://www.rechnung2e.de/e-rechnung-felder/bt-118), [Invoice-Ninja-Forum](https://forum.invoiceninja.com/t/e-invoice-xrechnung-de-invalid-vat-category-exemption-config-for-small-business-kleinunternehmer/22279)
- Praxisbericht PDF/A-3 und Mustang: [dev.to](https://dev.to/pdfik/factur-x-zugferd-from-html-how-to-embed-en-16931-xml-in-a-pdfa-3-and-actually-pass-verapdf-and-pgn)
