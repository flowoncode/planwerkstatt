import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import preact from '@preact/preset-vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/**
 * Trägt nach dem Build die Liste aller erzeugten Dateien und eine daraus
 * berechnete Versionskennung in dist/sw.js ein (Vorladen für den Offline-Betrieb).
 */
function serviceWorkerPrecache(): Plugin {
  let outDir = 'dist';
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]));
  return {
    name: 'service-worker-precache',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = join(outDir, 'sw.js');
      const files = walk(outDir)
        .filter((file) => file !== swPath)
        .sort();
      const hash = createHash('sha256');
      for (const file of files) hash.update(relative(outDir, file)).update(readFileSync(file));
      // index.html wird unter "./" abgelegt, alle anderen Dateien unter ihrem relativen Pfad.
      const urls = files.map((file) => relative(outDir, file).split(sep).join('/')).map((url) => (url === 'index.html' ? './' : `./${url}`));
      const sw = readFileSync(swPath, 'utf8')
        .replace("'__SW_VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace("const PRECACHE = ['./'];", `const PRECACHE = ${JSON.stringify(urls)};`);
      if (sw.includes('__SW_VERSION__') || !sw.includes(urls[1] ?? './')) throw new Error('sw.js: Platzhalter nicht gefunden');
      writeFileSync(swPath, sw);
    },
  };
}

/**
 * Optionale Zugangsabfrage: Die App fragt beim ersten Öffnen nach einer E-Mail-Adresse.
 * Erlaubt sind die Adressen, deren SHA-256-Werte in zugang.json stehen, sowie die
 * Adressen aus ZUGANG_EMAILS (kommagetrennt, in .env.local oder als Umgebungsvariable).
 * In den Build gelangen nur die SHA-256-Werte. Ohne Einträge gibt es keine Abfrage.
 * Neuen Wert erzeugen: npm run zugang -- name@beispiel.de
 */
function accessHashes(mode: string): string[] {
  const fromFile = (JSON.parse(readFileSync('zugang.json', 'utf8')) as { hashes: string[] }).hashes;
  const fromEnv = (loadEnv(mode, process.cwd(), 'ZUGANG_').ZUGANG_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .map((e) => createHash('sha256').update(e).digest('hex'));
  return [...new Set([...fromFile, ...fromEnv])];
}

// base './' : die App läuft unter jeder Adresse und in jedem Unterpfad (z. B. GitHub Pages).
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __ACCESS_HASHES__: JSON.stringify(accessHashes(mode)) },
  plugins: [preact(), serviceWorkerPrecache()],
  build: { target: 'es2022', sourcemap: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
}));
