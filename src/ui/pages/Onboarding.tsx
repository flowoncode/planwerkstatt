import { Logo } from '../components/Logo';
import { useState } from 'preact/hooks';
import { saveSettings } from '../../domain/actions';
import { pickFile } from '../../storage/fs';
import { connectFolder, getState, importDatabase, unlockFolder } from '../../storage/store';
import { CompanyForm, NumberPatternFields, TaxModeChoice } from '../components/settingsForms';
import { InstallButton } from '../install';
import { guarded } from '../toast';
import { useStore } from '../useStore';

const STEPS = ['Datenordner', 'Ihre Angaben', 'Steuer und Nummern'];

/** Ersteinrichtung in drei Schritten. Gespeichert wird erst am Ende. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [settings, setSettings] = useState(() => structuredClone(getState().db.settings));

  function finish(): void {
    saveSettings({
      company: settings.company,
      vatMode: settings.vatMode,
      invoiceNumberPattern: settings.invoiceNumberPattern,
      offerNumberPattern: settings.offerNumberPattern,
    });
    onDone();
  }

  return (
    <div class="onboarding">
      <div class="onboarding-card">
        <p class="brand">
          <Logo />
        </p>
        <ol class="steps" aria-label="Schritte der Einrichtung">
          {STEPS.map((label, i) => (
            <li key={label} aria-current={i === step ? 'step' : undefined} class={i < step ? 'done' : ''}>
              <span class="step-no">{i + 1}</span> {label}
            </li>
          ))}
        </ol>

        {step === 0 && <InstallButton variant="card" />}
        {step === 0 && <FolderStep onNext={() => setStep(1)} />}

        {step === 1 && (
          <section>
            <h1>Ihre Angaben</h1>
            <p class="muted">Diese Angaben erscheinen auf Ihren Angeboten und Rechnungen. Sie können sie später in den Einstellungen ändern.</p>
            <CompanyForm compact company={settings.company} onChange={(company) => setSettings({ ...settings, company })} />
            <div class="actions">
              <button type="button" class="btn" onClick={() => setStep(0)}>
                Zurück
              </button>
              <button type="button" class="btn btn-primary" disabled={!settings.company.name.trim()} onClick={() => setStep(2)}>
                Weiter
              </button>
            </div>
          </section>
        )}

        {step === 2 && (
          <section>
            <h1>Steuer und Nummern</h1>
            <TaxModeChoice value={settings.vatMode} onChange={(vatMode) => setSettings({ ...settings, vatMode })} />
            <h2>Nummernkreise</h2>
            <NumberPatternFields settings={settings} onChange={(patch) => setSettings({ ...settings, ...patch })} />
            <p class="muted small">Wenn Sie einen bestehenden Nummernkreis fortsetzen möchten, stellen Sie den Zählerstand später in den Einstellungen ein.</p>
            <div class="actions">
              <button type="button" class="btn" onClick={() => setStep(1)}>
                Zurück
              </button>
              <button type="button" class="btn btn-primary" onClick={finish}>
                Fertig
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function FolderStep({ onNext }: { onNext: () => void }) {
  const folder = useStore((s) => s.folder);

  async function loadBackup(): Promise<void> {
    const file = await pickFile('.json,application/json');
    if (file) await importDatabase(file);
  }

  if (folder.status === 'unsupported') {
    return (
      <section>
        <h1>Willkommen</h1>
        <p>
          Dieser Browser kann nicht automatisch in einen Ordner speichern. Sie können die App trotzdem nutzen: Ihre Daten bleiben in diesem
          Browser, und über <strong>„Daten sichern“</strong> laden Sie jederzeit eine Sicherungsdatei herunter.
        </p>
        <p class="notice">Für das automatische Speichern in einen Ordner (z. B. iCloud Drive) öffnen Sie die App bitte in Chrome oder Edge.</p>
        <div class="actions">
          <button type="button" class="btn" onClick={() => guarded(loadBackup)}>
            Vorhandene Sicherung laden
          </button>
          <button type="button" class="btn btn-primary" onClick={onNext}>
            Weiter
          </button>
        </div>
      </section>
    );
  }
  return (
    <section>
      <h1>Willkommen</h1>
      <p>
        Wählen Sie einen Ordner, in dem die App Ihre Daten und alle erzeugten PDF-Dateien ablegt – am besten in iCloud Drive, dann sind sie
        automatisch gesichert.
      </p>
      <p class="muted">Liegen in dem Ordner bereits Daten dieser App, werden sie geladen und Sie können sofort weiterarbeiten.</p>
      {folder.status === 'connected' && (
        <p class="notice notice-ok">
          <span class="dot dot-ok" aria-hidden="true" />
          Verbunden mit dem Ordner „{folder.name}“
        </p>
      )}
      <div class="actions">
        {folder.status === 'none' && (
          <button type="button" class="btn" onClick={onNext}>
            Später
          </button>
        )}
        {folder.status === 'locked' && (
          <button type="button" class="btn" onClick={() => guarded(unlockFolder)}>
            Zugriff auf „{folder.name}“ erneuern
          </button>
        )}
        {folder.status === 'connected' ? (
          <>
            <button type="button" class="btn" onClick={() => guarded(connectFolder)}>
              Anderen Ordner wählen
            </button>
            <button type="button" class="btn btn-primary" onClick={onNext}>
              Weiter
            </button>
          </>
        ) : (
          <button type="button" class="btn btn-primary" onClick={() => guarded(connectFolder)}>
            Ordner wählen
          </button>
        )}
      </div>
    </section>
  );
}
