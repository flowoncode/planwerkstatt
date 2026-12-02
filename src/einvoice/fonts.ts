/** Schriften für das PDF. PDF/A verlangt, dass alle Schriften eingebettet sind. */
import regularUrl from './fonts/Inter-Regular.ttf?url';
import boldUrl from './fonts/Inter-SemiBold.ttf?url';

export interface Fonts {
  regular: Uint8Array;
  bold: Uint8Array;
}

let cache: Promise<Fonts> | null = null;

async function load(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Schrift konnte nicht geladen werden (${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

export function loadFonts(): Promise<Fonts> {
  cache ??= Promise.all([load(regularUrl), load(boldUrl)]).then(([regular, bold]) => ({ regular, bold }));
  cache.catch(() => (cache = null));
  return cache;
}
