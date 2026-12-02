// Trägt die Prüfsumme einer E-Mail-Adresse in zugang.json ein: npm run zugang -- name@beispiel.de
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const email = (process.argv[2] ?? '').trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Aufruf: npm run zugang -- name@beispiel.de');
  process.exit(1);
}
const file = new URL('../zugang.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8'));
const hash = createHash('sha256').update(email).digest('hex');
if (!data.hashes.includes(hash)) data.hashes.push(hash);
writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Eingetragen. ${data.hashes.length} Adresse(n) freigeschaltet.`);
