import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCii } from '../src/einvoice/cii';
import { buildPdf } from '../src/einvoice/pdf';
import { fonts, invoice, samples, settings } from './fixtures';

const OUT = 'out/samples';

describe('E-Rechnung', () => {
  it('erzeugt für alle Beispielbelege XML und PDF (Prüfung durch scripts/validate-samples.sh)', async () => {
    mkdirSync(OUT, { recursive: true });
    const f = fonts();
    for (const [name, [doc, s]] of Object.entries(samples())) {
      const xml = buildCii(doc, s);
      const pdf = await buildPdf(doc, s, { xml, draft: false, fonts: f });
      expect(xml).toContain('<rsm:CrossIndustryInvoice');
      expect(new TextDecoder().decode(pdf.slice(0, 8))).toContain('%PDF-1.7');
      writeFileSync(`${OUT}/${name}.xml`, xml);
      writeFileSync(`${OUT}/${name}.pdf`, pdf);
    }
    // Angebot und Entwurf: PDF ohne eingebettete XML
    const offer = { ...invoice(), kind: 'angebot' as const, invoiceType: undefined, number: 'AN-2026-0001', items: [...invoice().items, { ...invoice().items[3]!, id: 'opt', optional: true }] };
    writeFileSync(`${OUT}/angebot.pdf`, await buildPdf(offer, settings(), { xml: null, draft: false, fonts: f }));
    writeFileSync(`${OUT}/entwurf.pdf`, await buildPdf({ ...invoice(), number: '', status: 'entwurf' }, settings(), { xml: null, draft: true, fonts: f }));
  }, 60_000);

  it('maskiert Sonderzeichen in der XML', () => {
    const xml = buildCii(invoice(), settings());
    expect(xml).toContain('&lt;inkl. Anfahrt&gt; &amp; Dokumentation');
    expect(xml).toContain('Müller &amp; Söhne');
  });

  it('lässt leere Elemente weg', () => {
    const [doc, s] = samples().minimal!;
    const xml = buildCii(doc, s);
    expect(xml).not.toMatch(/<ram:[A-Za-z]+><\/ram:/);
    expect(xml).not.toContain('BuyerReference');
  });
});
