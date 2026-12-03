import { useState } from 'preact/hooks';
import { saveSettings } from '../../domain/actions';
import { today } from '../../domain/calc';
import { counterKey } from '../../domain/numbering';
import type { Company, DocKind, DocLayout, EInvoiceProfile, Settings } from '../../domain/types';
import { pickFile } from '../../storage/fs';
import { connectFolder, disconnectFolder, exportDatabase, importDatabase, unlockFolder } from '../../storage/store';
import { ConfirmDialog } from '../components/Dialog';
import { Checkbox, NumberField, SelectField, TextArea, TextField } from '../components/fields';
import { VAT_OPTIONS } from '../components/ItemsEditor';
import { CompanyForm, NumberPatternFields, TaxModeChoice } from '../components/settingsForms';
import { guarded, showToast } from '../toast';
import { useStore } from '../useStore';

const MAX_LOGO_BYTES = 1024 * 1024;

const LAYOUTS: ReadonlyArray<readonly [DocLayout, string, string]> = [
  ['klassisch', 'Klassisch', 'Tabelle mit Positionen, Angaben zum Büro in der Fußzeile. Das Logo steht klein oben rechts.'],
  ['brief', 'Brief', 'Briefkopf über die ganze Breite, Positionen als Text mit Betrag, Angaben zum Büro in einer Spalte rechts.'],
];

const PROFILES: ReadonlyArray<readonly [EInvoiceProfile, string, string]> = [
  ['en16931', 'ZUGFeRD (EN 16931)', 'PDF mit eingebetteter E-Rechnung – für Unternehmen und Privatkunden die übliche Wahl.'],
  ['xrechnung', 'ZUGFeRD XRechnung', 'Für Behörden: zusätzlich wird die XML-Datei abgelegt; Leitweg-ID des Kunden erforderlich.'],
];

/** Einstellungen. Jede Änderung wird sofort gespeichert. */
export function SettingsPage() {
  const settings = useStore((s) => s.db.settings);
  return (
    <div class="page page-settings">
      <header class="page-head">
        <h1>Einstellungen</h1>
      </header>

      <section class="card">
        <h2>Ihre Angaben</h2>
        <CompanyForm company={settings.company} onChange={(company) => saveSettings({ company })} />
        <Logo company={settings.company} />
      </section>

      <section class="card">
        <h2>Steuer und Fristen</h2>
        <TaxModeChoice value={settings.vatMode} onChange={(vatMode) => saveSettings({ vatMode })} />
        <div class="form-grid">
          {settings.vatMode === 'standard' && (
            <SelectField label="Üblicher Steuersatz" class="span-2" value={settings.defaultVatRate} options={VAT_OPTIONS} onChange={(defaultVatRate) => saveSettings({ defaultVatRate })} />
          )}
          <NumberField label="Zahlungsziel" class="span-2" suffix="Tage" maxDecimals={0} value={settings.paymentDays} onChange={(v) => saveSettings({ paymentDays: v ?? 0 })} />
          <NumberField label="Angebote gültig" class="span-2" suffix="Tage" maxDecimals={0} value={settings.offerValidDays} onChange={(v) => saveSettings({ offerValidDays: v ?? 0 })} />
        </div>
      </section>

      <section class="card">
        <h2>Nummernkreise</h2>
        <NumberPatternFields settings={settings} onChange={saveSettings} />
        <div class="form-grid">
          <Counter settings={settings} kind="rechnung" label="Zuletzt vergebene Rechnung" />
          <Counter settings={settings} kind="angebot" label="Zuletzt vergebenes Angebot" />
        </div>
        <p class="notice notice-warn small">
          Zählerstände nur ändern, um einen bestehenden Nummernkreis fortzusetzen. Rechnungsnummern müssen fortlaufend und einmalig sein.
        </p>
      </section>

      <section class="card">
        <h2>Standardtexte</h2>
        <div class="form-grid">
          <TextArea label="Rechnung: Einleitung" class="span-3" value={settings.introInvoice} onInput={(introInvoice) => saveSettings({ introInvoice })} />
          <TextArea label="Rechnung: Schlusstext" class="span-3" value={settings.outroInvoice} onInput={(outroInvoice) => saveSettings({ outroInvoice })} />
          <TextArea label="Angebot: Einleitung" class="span-3" value={settings.introOffer} onInput={(introOffer) => saveSettings({ introOffer })} />
          <TextArea label="Angebot: Schlusstext" class="span-3" value={settings.outroOffer} onInput={(outroOffer) => saveSettings({ outroOffer })} />
        </div>
      </section>

      <section class="card">
        <h2>PDF und E-Rechnung</h2>
        <fieldset class="choice">
          <legend>Format der E-Rechnung</legend>
          {PROFILES.map(([profile, label, text]) => (
            <label key={profile} class="choice-option">
              <input type="radio" name="profile" checked={settings.profile === profile} onChange={() => saveSettings({ profile })} />
              <span>
                <strong>{label}</strong>
                <small>{text}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset class="choice">
          <legend>Aussehen der Belege</legend>
          {LAYOUTS.map(([layout, label, text]) => (
            <label key={layout} class="choice-option">
              <input type="radio" name="layout" checked={settings.layout === layout} onChange={() => saveSettings({ layout })} />
              <span>
                <strong>{label}</strong>
                <small>{text}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <Checkbox
          label="Hinweis zur Aufbewahrung (zwei Jahre) auf jeder Rechnung, nicht nur bei Privatpersonen"
          checked={settings.retentionNoteAlways}
          onChange={(retentionNoteAlways) => saveSettings({ retentionNoteAlways })}
        />
        <div class="form-grid">
          <TextField label="Akzentfarbe im PDF" type="color" class="span-2" value={settings.accentColor} onInput={(accentColor) => saveSettings({ accentColor })} />
        </div>
      </section>

      <FolderSection />
      <BackupSection />
    </div>
  );
}

function Counter({ settings, kind, label }: { settings: Settings; kind: DocKind; label: string }) {
  const pattern = kind === 'rechnung' ? settings.invoiceNumberPattern : settings.offerNumberPattern;
  const key = counterKey(kind, pattern, today());
  const perYear = key !== kind;
  return (
    <NumberField
      label={`${label}${perYear ? ` ${today().slice(0, 4)}` : ''}`}
      class="span-3"
      hint="Laufende Nummer; 0 = noch keine vergeben."
      maxDecimals={0}
      value={settings.counters[key] ?? 0}
      onChange={(v) => saveSettings({ counters: { ...settings.counters, [key]: Math.max(0, Math.round(v ?? 0)) } })}
    />
  );
}

function Logo({ company }: { company: Company }) {
  async function upload(): Promise<void> {
    const file = await pickFile('image/png,image/jpeg');
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) throw new Error('Bitte eine PNG- oder JPEG-Datei wählen.');
    if (file.size > MAX_LOGO_BYTES) throw new Error('Das Logo ist zu groß. Bitte eine Datei mit höchstens 1 MB wählen.');
    // Über eine Zeichenfläche neu kodieren: Das ergibt immer ein RGB-Bild. Ein CMYK-JPEG aus der
    // Druckvorstufe würde das PDF/A-3 ungültig machen (veraPDF 6.2.4.3).
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const logo = canvas.toDataURL('image/png');
    saveSettings({ company: { ...company, logo } });
  }
  return (
    <div class="logo-row">
      {company.logo ? <img src={company.logo} alt="Ihr Logo" /> : <span class="muted">Kein Logo</span>}
      <button type="button" class="btn" onClick={() => guarded(upload)}>
        {company.logo ? 'Logo ersetzen' : 'Logo hochladen'}
      </button>
      {company.logo && (
        <button type="button" class="btn btn-quiet" onClick={() => saveSettings({ company: { ...company, logo: undefined } })}>
          Entfernen
        </button>
      )}
      <span class="muted small">PNG oder JPEG, höchstens 1 MB. Im Brief-Layout ist das der Briefkopf über die ganze Breite.</span>
    </div>
  );
}

function FolderSection() {
  const folder = useStore((s) => s.folder);
  return (
    <section class="card">
      <h2>Datenordner</h2>
      {folder.status === 'unsupported' && (
        <p class="notice">
          Dieser Browser kann nicht automatisch in einen Ordner speichern. Die Daten liegen nur in diesem Browser – bitte sichern Sie sie regelmäßig
          über „Sicherung herunterladen“. Für das automatische Speichern in einen Ordner öffnen Sie die App in Chrome oder Edge.
        </p>
      )}
      {folder.status === 'none' && (
        <>
          <p>Es ist kein Ordner verbunden. Die Daten liegen derzeit nur in diesem Browser.</p>
          <div class="actions actions-start">
            <button type="button" class="btn btn-primary" onClick={() => guarded(connectFolder)}>
              Ordner wählen
            </button>
          </div>
        </>
      )}
      {folder.status === 'locked' && (
        <>
          <p>Der Browser braucht eine neue Erlaubnis für den Ordner „{folder.name}“.</p>
          <div class="actions actions-start">
            <button type="button" class="btn btn-primary" onClick={() => guarded(unlockFolder)}>
              Zugriff erneuern
            </button>
            <button type="button" class="btn" onClick={() => guarded(disconnectFolder)}>
              Verbindung trennen
            </button>
          </div>
        </>
      )}
      {folder.status === 'connected' && (
        <>
          <p>
            <span class="dot dot-ok" aria-hidden="true" />
            Verbunden mit dem Ordner <strong>„{folder.name}“</strong>. Dort liegen die Datei „daten.json“, tägliche Sicherungen und alle ausgestellten
            PDF-Dateien.
          </p>
          <div class="actions actions-start">
            <button type="button" class="btn" onClick={() => guarded(connectFolder)}>
              Anderen Ordner wählen
            </button>
            <button type="button" class="btn" onClick={() => guarded(disconnectFolder)}>
              Verbindung trennen
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function BackupSection() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function restore(): Promise<void> {
    if (!file) return;
    setBusy(true);
    await guarded(async () => {
      await importDatabase(file);
      showToast('Die Sicherung wurde eingespielt.');
    }, 'Die Sicherung konnte nicht eingespielt werden: ');
    setBusy(false);
    setFile(null);
  }

  return (
    <section class="card">
      <h2>Sicherung</h2>
      <p>Alle Daten als eine Datei herunterladen oder eine frühere Sicherung wieder einspielen.</p>
      <div class="actions actions-start">
        <button type="button" class="btn" onClick={exportDatabase}>
          Sicherung herunterladen
        </button>
        <button type="button" class="btn" onClick={() => guarded(async () => setFile(await pickFile('.json,application/json')))}>
          Sicherung einspielen …
        </button>
      </div>
      {file && (
        <ConfirmDialog title="Sicherung einspielen" confirmLabel="Alle Daten ersetzen" danger busy={busy} onConfirm={() => void restore()} onClose={() => setFile(null)}>
          <p>
            Die Sicherung „{file.name}“ <strong>ersetzt alle Daten</strong> in der App: Einstellungen, Kunden, Leistungen und Belege.
          </p>
          <p class="muted">Tipp: Laden Sie vorher über „Sicherung herunterladen“ den aktuellen Stand herunter.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
