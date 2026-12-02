// Erzeugt die PNG-Icons der PWA aus einer SVG-Vorlage: node scripts/make-icons.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));

/** `inset`: Anteil des Randes; maskierbare Icons brauchen eine Sicherheitszone und keinen eigenen Eckenradius. */
const svg = (maskable) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">
  <rect width="64" height="64" rx="${maskable ? 0 : 14}" fill="#2c5a86"/>
  <g transform="${maskable ? 'translate(32 32) scale(0.78) translate(-32 -32)' : ''}">
    <path d="M21 13h16l8 8v28a2 2 0 0 1-2 2H21a2 2 0 0 1-2-2V15a2 2 0 0 1 2-2z" fill="#fff"/>
    <path d="M37 13v6a2 2 0 0 0 2 2h6z" fill="#b9cde0"/>
    <path d="M25 30h14M25 36h14M25 42h8" stroke="#2c5a86" stroke-width="2.5" stroke-linecap="round"/>
  </g>
</svg>`;

const browser = await chromium.launch();
for (const [name, size, maskable] of [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-192.png', 192, true],
  ['icon-maskable-512.png', 512, true],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;background:transparent">${svg(maskable)}</body>`);
  await page.screenshot({ path: out(name), omitBackground: true });
  await page.close();
  console.log('geschrieben:', name);
}
await browser.close();
