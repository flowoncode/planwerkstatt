/**
 * PDF-Erzeugung mit pdfkit als PDF/A-3b. Bei Rechnungen wird die E-Rechnungs-XML
 * eingebettet (ZUGFeRD/Factur-X): Das PDF ist das Sichtexemplar, die XML der
 * maschinenlesbare, rechtlich maßgebliche Teil. Beide entstehen aus denselben
 * Daten und derselben Berechnung (calcTotals).
 *
 * PDF/A-Regeln, die hier eingehalten werden müssen: nur eingebettete Schriften,
 * nur RGB-Farben, keine Verschlüsselung, XMP-Metadaten mit Factur-X-Schema.
 */
import PDFDocument from 'pdfkit';
import { toBytes } from 'pdfkit/output';
import { STORNO_TERMS, docTitle, prepaidTax, retentionNote } from '../domain/labels';
import { calcTotals, formatDate, formatMoney, formatNumber, type Totals } from '../domain/calc';
import { UNITS, type Company, type Doc, type Settings } from '../domain/types';
import { EXEMPTION, PROFILES } from './cii';
import type { Fonts } from './fonts';
import { facturXXmp } from './xmp';

const MM = 72 / 25.4;
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const LEFT = 25 * MM;
const RIGHT = PAGE_W - 20 * MM;
const WIDTH = RIGHT - LEFT;
const TOP = 20 * MM;
/** Unterkante des Inhaltsbereichs; darunter steht die Fußzeile. */
const BOTTOM = PAGE_H - 31 * MM;

/** Tabellenziffern für reine Zahlen und Datumsangaben: gleich breite Ziffern, damit Beträge sauber untereinander stehen. */
const TABULAR: PDFKit.Mixins.OpenTypeFeatures[] = ['tnum'];
const features = (s: string): PDFKit.Mixins.OpenTypeFeatures[] | undefined => (/^[\d.,%€()−\s–-]+$/.test(s) ? TABULAR : undefined);

const TEXT = '#1a1a1a';
const MUTED = '#666666';
const LINE = '#cccccc';

const COUNTRIES: Record<string, string> = {
  AT: 'Österreich', CH: 'Schweiz', FR: 'Frankreich', IT: 'Italien', NL: 'Niederlande', BE: 'Belgien',
  LU: 'Luxemburg', DK: 'Dänemark', PL: 'Polen', CZ: 'Tschechien', ES: 'Spanien', GB: 'Vereinigtes Königreich',
  US: 'USA', SE: 'Schweden', LI: 'Liechtenstein',
};

export interface PdfOptions {
  /** E-Rechnungs-XML zum Einbetten; null bei Angeboten und Entwürfen */
  xml: string | null;
  draft: boolean;
  /** Schriften; ohne Angabe werden sie aus der App geladen */
  fonts?: Fonts;
}

type Pdf = PDFKit.PDFDocument;
interface TextOpts {
  width?: number;
  align?: 'left' | 'right' | 'center';
  size?: number;
  bold?: boolean;
  color?: string;
  lineGap?: number;
}

const price = (n: number): string => {
  const s = formatNumber(n, 4);
  const dec = s.includes(',') ? s.split(',')[1]!.length : 0;
  return dec === 0 ? `${s},00` : dec === 1 ? `${s}0` : s;
};
const percentText = (n: number): string => `${formatNumber(n, 2)} %`;
const formatIban = (s: string): string => s.replace(/\s/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim();
/** Prüft, ob die eingebettete Schrift ein Zeichen enthält; wird in buildPdf gesetzt. */
let hasGlyph: (codePoint: number) => boolean = () => true;
/** Ersatz für gängige Zeichen, die der Schrift fehlen. */
const SUBSTITUTE: Record<string, string> = { '⌀': 'Ø', '☐': '[ ]', '☑': '[x]', '☒': '[x]', '\u2028': '\n', '\u2029': '\n', '\u0085': '\n' };
/**
 * Text für das PDF vorbereiten. PDF/A verbietet Zeichen ohne Glyphe (veraPDF 6.2.11.8), deshalb wird
 * jedes Zeichen, das die Schrift nicht kennt (Emoji, Ligaturen aus kopierten PDFs, fremde Schriften),
 * ersetzt: erst durch seine Zerlegung (ﬁ wird fi), sonst durch ein Fragezeichen.
 */
const clean = (s: string): string => {
  let out = '';
  for (const ch of s.replace(/\r\n?/g, '\n').replace(/\t/g, ' ')) {
    const cp = ch.codePointAt(0)!;
    if (ch === '\n') out += ch;
    else if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0 && ch !== '\u0085')) continue;
    else if (cp === 0xfe0f || cp === 0x200d || cp === 0x200b || cp === 0xfeff) continue;
    else if (hasGlyph(cp)) out += ch;
    else if (SUBSTITUTE[ch] !== undefined) out += SUBSTITUTE[ch];
    else {
      const parts = [...ch.normalize('NFKD')];
      out += parts.length > 0 && parts.every((p) => hasGlyph(p.codePointAt(0)!)) && parts.join('') !== ch ? parts.join('') : '?';
    }
  }
  return out;
};
/** Reine Zahlen und Beträge dürfen nicht mitten in der Zahl umbrechen. */
const isFigure = (s: string): boolean => /^[−(-]?[\d.]+(,\d+)?( ?[€%])?\)?$/.test(s.trim());

class Writer {
  y = TOP;
  constructor(readonly pdf: Pdf) {}

  private apply(o: TextOpts): void {
    this.pdf.font(o.bold ? 'bold' : 'regular').fontSize(o.size ?? 9.5).fillColor(o.color ?? TEXT);
  }

  height(text: string, o: TextOpts = {}): number {
    this.apply(o);
    const s = clean(text);
    return this.pdf.heightOfString(s, { width: o.width ?? WIDTH, lineGap: o.lineGap ?? 1.5, features: features(s) });
  }

  /** Text an fester Stelle; verändert die Schreibposition nicht. */
  at(text: string, x: number, y: number, o: TextOpts = {}): number {
    this.apply(o);
    const s = clean(text);
    const width = o.width ?? WIDTH;
    if (isFigure(s)) {
      // Zahl passt nicht in die Spalte: Schrift verkleinern statt umbrechen.
      let size = o.size ?? 9.5;
      while (size > 5 && this.pdf.widthOfString(s, { features: features(s) }) > width) this.pdf.fontSize((size -= 0.5));
      const opts = { width, align: o.align ?? 'left', lineGap: o.lineGap ?? 1.5, features: features(s), lineBreak: false };
      const h = this.pdf.currentLineHeight(true);
      const w = this.pdf.widthOfString(s, { features: features(s) });
      this.pdf.text(s, o.align === 'right' ? x + width - w : x, y, { ...opts, width: undefined, align: 'left' });
      return h;
    }
    const opts = { width, align: o.align ?? 'left', lineGap: o.lineGap ?? 1.5, features: features(s) };
    this.pdf.text(s, x, y, opts);
    return this.pdf.heightOfString(s, opts);
  }

  /** Absatz über die volle Breite an der Schreibposition, mit Seitenumbruch. */
  paragraph(text: string, o: TextOpts = {}, gapAfter = 8): void {
    for (const block of clean(text).split(/\n{2,}/)) {
      if (!block.trim()) continue;
      const h = this.height(block, o);
      this.ensure(h);
      this.at(block, LEFT, this.y, o);
      this.y += h + gapAfter;
    }
  }

  rule(y: number, x1 = LEFT, x2 = RIGHT, color = LINE, width = 0.5): void {
    this.pdf.moveTo(x1, y).lineTo(x2, y).lineWidth(width).strokeColor(color).stroke();
  }

  /** Sorgt für genügend Platz; liefert true, wenn eine neue Seite begonnen wurde. */
  ensure(h: number): boolean {
    if (this.y + h <= BOTTOM) return false;
    this.pdf.addPage();
    this.y = TOP;
    return true;
  }
}

function addressLines(a: { name: string; addition?: string; street: string; zip: string; city: string; country: string }): string[] {
  const country = a.country && a.country.toUpperCase() !== 'DE' ? (COUNTRIES[a.country.toUpperCase()] ?? a.country.toUpperCase()) : '';
  return [a.name, a.addition ?? '', ...a.street.split('\n'), `${a.zip} ${a.city}`.trim(), country].map((l) => l.trim()).filter(Boolean);
}

function drawHeader(w: Writer, doc: Doc, c: Company, accent: string): void {
  const { pdf } = w;
  let logoWidth = 0;
  if (c.logo) {
    try {
      const maxW = 50 * MM;
      const maxH = 22 * MM;
      pdf.image(c.logo, RIGHT - maxW, 14 * MM, { fit: [maxW, maxH], align: 'right' });
      logoWidth = maxW + 10;
    } catch {
      /* unlesbares Logo wird ausgelassen */
    }
  }
  const nameH = w.at(c.name, LEFT, 16 * MM, { size: 15, bold: true, color: accent, width: WIDTH - logoWidth });
  if (c.tagline) w.at(c.tagline, LEFT, 16 * MM + nameH + 1, { size: 9, color: MUTED, width: WIDTH - logoWidth });

  // Anschriftfeld nach DIN 5008 (Form B): Rücksendeangabe, darunter die Empfängeranschrift
  const sender = [c.name, c.street.split('\n')[0], `${c.zip} ${c.city}`].filter(Boolean).join(' · ');
  w.at(sender, LEFT, 45 * MM, { size: 6.5, color: MUTED, width: 85 * MM });
  w.rule(45 * MM + 10, LEFT, LEFT + 85 * MM);
  let y = 50 * MM;
  for (const line of addressLines(doc.customer)) y += w.at(line, LEFT, y, { size: 10.5, width: 85 * MM }) + 1;

  // Informationsblock rechts
  const isInvoice = doc.kind === 'rechnung';
  const rows: [string, string][] = [];
  rows.push([isInvoice ? 'Rechnungsnummer' : 'Angebotsnummer', doc.number || '(Entwurf)']);
  rows.push([isInvoice ? 'Rechnungsdatum' : 'Datum', formatDate(doc.date)]);
  if (isInvoice && doc.serviceFrom) {
    const period = doc.serviceTo && doc.serviceTo !== doc.serviceFrom;
    rows.push(period ? ['Leistungszeitraum', `${formatDate(doc.serviceFrom)} – ${formatDate(doc.serviceTo)}`] : ['Leistungsdatum', formatDate(doc.serviceFrom)]);
  }
  if (!isInvoice && doc.dueDate) rows.push(['Gültig bis', formatDate(doc.dueDate)]);
  if (doc.customer.number) rows.push(['Kundennummer', doc.customer.number]);
  if (doc.orderReference) rows.push(['Ihre Bestellung', doc.orderReference]);
  if (doc.contractReference) rows.push(['Vertrag', doc.contractReference]);
  if (doc.customer.buyerReference) rows.push(['Leitweg-ID', doc.customer.buyerReference]);
  if (doc.customer.vatId) rows.push(['Ihre USt-IdNr.', doc.customer.vatId]);
  if (doc.precedingNumber) rows.push(['Zu Rechnung', `${doc.precedingNumber}${doc.precedingDate ? ` vom ${formatDate(doc.precedingDate)}` : ''}`]);

  const bx = LEFT + 95 * MM;
  const bw = RIGHT - bx;
  const labelW = bw * 0.38;
  let by = 50 * MM;
  for (const [label, value] of rows) {
    w.at(label, bx, by + 0.8, { size: 8, color: MUTED, width: labelW });
    by += Math.max(w.at(value, bx + labelW, by, { size: 9.5, width: bw - labelW, align: 'right' }), 11) + 3;
  }
  w.y = Math.max(y, by, 92 * MM) + 8 * MM;
}

interface Column {
  key: 'pos' | 'text' | 'qty' | 'unit' | 'price' | 'vat' | 'total';
  label: string;
  x: number;
  width: number;
  align: 'left' | 'right';
}

function columns(showVat: boolean): Column[] {
  const fixed: [Column['key'], string, number, 'left' | 'right'][] = [
    ['qty', 'Menge', 40, 'right'],
    ['unit', 'Einheit', 44, 'left'],
    ['price', 'Einzelpreis', 60, 'right'],
    ...(showVat ? ([['vat', 'USt', 30, 'right']] as [Column['key'], string, number, 'left' | 'right'][]) : []),
    ['total', 'Gesamt', 64, 'right'],
  ];
  const posW = 24;
  const gap = 8;
  const fixedW = fixed.reduce((s, f) => s + f[2] + gap, 0);
  const cols: Column[] = [
    { key: 'pos', label: 'Pos.', x: LEFT, width: posW, align: 'left' },
    { key: 'text', label: 'Bezeichnung', x: LEFT + posW, width: WIDTH - posW - fixedW, align: 'left' },
  ];
  let x = LEFT + posW + (WIDTH - posW - fixedW) + gap;
  for (const [key, label, width, align] of fixed) {
    cols.push({ key, label, x, width, align });
    x += width + gap;
  }
  return cols;
}

function drawTableHead(w: Writer, cols: Column[], accent: string): void {
  for (const c of cols) w.at(c.label, c.x, w.y, { size: 8, bold: true, color: accent, width: c.width, align: c.align });
  w.y += 13;
  w.rule(w.y, LEFT, RIGHT, accent, 0.8);
  w.y += 5;
}

function drawItems(w: Writer, doc: Doc, t: Totals, accent: string): void {
  const showVat = doc.vatMode === 'standard' && t.groups.length > 1;
  const cols = columns(showVat);
  const col = (k: Column['key']): Column => cols.find((c) => c.key === k)!;
  w.ensure(60);
  drawTableHead(w, cols, accent);

  const all = calcTotals({ ...doc, items: doc.items.map((i) => ({ ...i, optional: false })) }).lines;
  let pos = 0;
  all.forEach((l, index) => {
    const it = doc.items[index]!;
    const optional = !!it.optional;
    const textCol = col('text');
    const title = optional ? `${it.title} (optional)` : it.title;
    const titleH = w.height(title, { bold: true, width: textCol.width });
    const descH = it.description ? w.height(it.description, { size: 8.5, width: textCol.width }) + 1.5 : 0;
    const discText = l.discount ? `abzüglich ${percentText(it.discountPercent ?? 0)} Rabatt: −${formatMoney(l.discount)}` : '';
    const discH = discText ? w.height(discText, { size: 8.5, width: textCol.width }) + 1.5 : 0;
    const rowH = titleH + descH + discH;
    if (w.ensure(rowH + 8)) drawTableHead(w, cols, accent);

    const y = w.y;
    const color = optional ? MUTED : TEXT;
    w.at(optional ? '–' : String(++pos), col('pos').x, y, { width: col('pos').width, color });
    w.at(title, textCol.x, y, { bold: true, width: textCol.width, color });
    if (it.description) w.at(it.description, textCol.x, y + titleH + 1.5, { size: 8.5, width: textCol.width, color: MUTED });
    if (discText) w.at(discText, textCol.x, y + titleH + descH + 1.5, { size: 8.5, width: textCol.width, color: MUTED });
    w.at(formatNumber(it.quantity), col('qty').x, y, { width: col('qty').width, align: 'right', color });
    w.at(UNITS[it.unit] ?? it.unit, col('unit').x, y, { width: col('unit').width, color });
    w.at(price(it.unitPrice), col('price').x, y, { width: col('price').width, align: 'right', color });
    if (showVat) w.at(percentText(l.rate), col('vat').x, y, { width: col('vat').width, align: 'right', color });
    w.at(optional ? `(${formatMoney(l.net, false)})` : formatMoney(l.net, false), col('total').x, y, { width: col('total').width, align: 'right', color });
    w.y = y + rowH + 5;
    w.rule(w.y - 1);
    w.y += 4;
  });
}

function drawTotals(w: Writer, doc: Doc, t: Totals, accent: string): void {
  type Row = { label: string; value: string; bold?: boolean; ruleAbove?: boolean; small?: string };
  const rows: Row[] = [];
  const noVat = doc.vatMode !== 'standard';
  if (t.allowanceTotal) {
    rows.push({ label: 'Zwischensumme', value: formatMoney(t.lineTotal) });
    rows.push({ label: `Nachlass ${percentText(doc.discountPercent ?? 0)}`, value: `−${formatMoney(t.allowanceTotal)}` });
  }
  if (noVat) {
    rows.push({ label: 'Gesamtbetrag', value: formatMoney(t.gross), bold: true, ruleAbove: !!t.allowanceTotal });
  } else {
    rows.push({ label: 'Nettobetrag', value: formatMoney(t.net) });
    for (const g of t.groups) {
      const basis = t.groups.length > 1 ? ` auf ${formatMoney(g.basis)}` : '';
      rows.push({ label: `Umsatzsteuer ${percentText(g.rate)}${basis}`, value: formatMoney(g.tax) });
    }
    rows.push({ label: doc.kind === 'rechnung' ? 'Rechnungsbetrag' : 'Gesamtbetrag', value: formatMoney(t.gross), bold: true, ruleAbove: true });
  }
  if (doc.prepaid?.length) {
    for (const p of doc.prepaid) {
      rows.push({
        label: `abzüglich Abschlagsrechnung ${p.number} vom ${formatDate(p.date)}`,
        small:
          `Rechnungsbetrag ${formatMoney(p.gross)}` +
          (p.tax !== undefined && !noVat ? `, darin Umsatzsteuer ${formatMoney(p.tax)}` : '') +
          (p.paid !== p.gross
            ? `, erhaltene Zahlung ${formatMoney(p.paid)}` +
              (p.tax !== undefined && !noVat && p.paid > 0 ? `, darin Umsatzsteuer ${formatMoney(prepaidTax(p))}` : '')
            : ''),
        value: `−${formatMoney(p.paid)}`,
      });
    }
    rows.push({ label: 'Noch zu zahlen', value: formatMoney(t.due), bold: true, ruleAbove: true });
  }

  const bw = Math.min(WIDTH, doc.prepaid?.length ? 330 : 250);
  const bx = RIGHT - bw;
  const valueW = 86;
  const labelW = bw - valueW - 6;
  const heights = rows.map((r) => w.height(r.label, { width: labelW, bold: r.bold }) + (r.small ? w.height(r.small, { width: labelW, size: 8 }) + 1 : 0));
  w.ensure(heights.reduce((s, h) => s + h + 6, 12));
  w.y += 4;
  rows.forEach((r, i) => {
    if (r.ruleAbove) {
      w.rule(w.y, bx, RIGHT, accent, 0.8);
      w.y += 5;
    }
    const size = r.bold ? 10.5 : 9.5;
    const h = w.at(r.label, bx, w.y, { width: labelW, bold: r.bold, size });
    if (r.small) w.at(r.small, bx, w.y + h + 1, { width: labelW, size: 8, color: MUTED });
    w.at(r.value, RIGHT - valueW, w.y, { width: valueW, align: 'right', bold: r.bold, size });
    w.y += heights[i]! + 5;
  });
  w.y += 10;
}

function closingTexts(doc: Doc, t: Totals, c: Company): string[] {
  const out: string[] = [];
  const isInvoice = doc.kind === 'rechnung';
  if (doc.vatMode === 'kleinunternehmer') out.push(`${EXEMPTION.E!.reason}.`);
  if (doc.vatMode === 'reverse-charge') out.push('Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge).');
  if (isInvoice && doc.invoiceType !== 'storno' && t.due > 0) {
    let s = doc.dueDate
      ? `Bitte überweisen Sie den Betrag von ${formatMoney(t.due)} bis zum ${formatDate(doc.dueDate)} unter Angabe der Rechnungsnummer auf das unten genannte Konto.`
      : `Bitte überweisen Sie den Betrag von ${formatMoney(t.due)} unter Angabe der Rechnungsnummer auf das unten genannte Konto.`;
    if (doc.skontoPercent && doc.skontoDays) {
      s += ` Bei Zahlung innerhalb von ${doc.skontoDays} Tagen ab Rechnungsdatum gewähre ich ${percentText(doc.skontoPercent)} Skonto (${formatMoney(t.skonto)}), es sind dann ${formatMoney(t.due - t.skonto)} zu zahlen.`;
    }
    out.push(s);
  }
  if (isInvoice && doc.invoiceType === 'storno') out.push(STORNO_TERMS);
  if (!isInvoice && doc.dueDate) out.push(`Dieses Angebot ist gültig bis zum ${formatDate(doc.dueDate)}.`);
  if (!isInvoice && t.optionalLines.length) out.push('Als „optional“ gekennzeichnete Positionen sind in der Summe nicht enthalten.');
  const retention = retentionNote(doc);
  if (retention) out.push(retention);
  if (doc.outro?.trim()) out.push(doc.outro.trim());
  out.push(`Mit freundlichen Grüßen\n${c.contactName || c.name}`);
  return out;
}

function drawFooters(w: Writer, c: Company): void {
  const { pdf } = w;
  const range = pdf.bufferedPageRange();
  const colW = WIDTH / 3;
  const cols: string[][] = [
    [c.name, ...c.street.split('\n'), `${c.zip} ${c.city}`],
    [c.phone ? `Tel. ${c.phone}` : '', c.email, c.website ?? '', c.registration ?? ''],
    [
      c.taxNumber ? `Steuernummer ${c.taxNumber}` : '',
      c.vatId ? `USt-IdNr. ${c.vatId}` : '',
      [c.bankName, c.accountHolder && c.accountHolder !== c.name ? `Inh. ${c.accountHolder}` : ''].filter(Boolean).join(', '),
      c.iban ? `IBAN ${formatIban(c.iban)}` : '',
      c.bic ? `BIC ${c.bic}` : '',
    ],
  ];
  for (let i = 0; i < range.count; i++) {
    pdf.switchToPage(range.start + i);
    // Die Fußzeile liegt im unteren Seitenrand; ohne Rand 0 würde pdfkit eine neue Seite beginnen.
    pdf.page.margins.bottom = 0;
    const y = PAGE_H - 26 * MM;
    w.rule(y);
    cols.forEach((lines, n) => {
      w.at(lines.map((l) => l.trim()).filter(Boolean).join('\n'), LEFT + n * colW, y + 6, { size: 7, color: MUTED, width: colW - 8, lineGap: 1 });
    });
    if (range.count > 1) {
      w.at(`Seite ${i + 1} von ${range.count}`, LEFT, y - 12, { size: 7, color: MUTED, align: 'right' });
    }
  }
}

function drawDraftMark(pdf: Pdf): void {
  pdf.save();
  pdf.rotate(-45, { origin: [PAGE_W / 2, PAGE_H / 2] });
  pdf.font('bold').fontSize(90).fillColor('#eeeeee');
  pdf.text('ENTWURF', 0, PAGE_H / 2 - 55, { width: PAGE_W, align: 'center', lineBreak: false });
  pdf.restore();
}

export async function buildPdf(doc: Doc, settings: Settings, opts: PdfOptions): Promise<Uint8Array> {
  const fonts = opts.fonts ?? (await (await import('./fonts')).loadFonts());
  const c = settings.company;
  const accent = /^#[0-9a-f]{6}$/i.test(settings.accentColor) ? settings.accentColor : '#1f3a5f';
  const t = calcTotals(doc);
  const title = docTitle(doc);
  const now = new Date();

  const pdf: Pdf = new PDFDocument({
    size: 'A4',
    margins: { top: TOP, bottom: PAGE_H - BOTTOM, left: LEFT, right: PAGE_W - RIGHT },
    pdfVersion: '1.7',
    subset: 'PDF/A-3b',
    bufferPages: true,
    lang: 'de-DE',
    displayTitle: true,
    // Im Browser kennt pdfkit keine Standardschriften; PDF/A erlaubt ohnehin nur eingebettete.
    font: null,
    info: {
      Title: [title, doc.number].filter(Boolean).join(' '),
      Author: c.name,
      Subject: doc.subject || title,
      Creator: 'Rechnungs-App',
      Producer: 'pdfkit',
      CreationDate: now,
      ModDate: now,
    },
  } as unknown as PDFKit.PDFDocumentOptions);
  const result = toBytes(pdf);
  pdf.registerFont('regular', fonts.regular as unknown as Buffer);
  pdf.registerFont('bold', fonts.bold as unknown as Buffer);
  pdf.font('regular');
  const fontkit = (pdf as unknown as { _font?: { font?: { hasGlyphForCodePoint?: (cp: number) => boolean } } })._font?.font;
  hasGlyph = fontkit?.hasGlyphForCodePoint ? (cp) => fontkit.hasGlyphForCodePoint!(cp) : () => true;

  if (opts.draft) {
    drawDraftMark(pdf);
    pdf.on('pageAdded', () => drawDraftMark(pdf));
  }

  const w = new Writer(pdf);
  drawHeader(w, doc, c, accent);

  w.at([title, doc.number ? `Nr. ${doc.number}` : ''].filter(Boolean).join(' '), LEFT, w.y, { size: 15, bold: true, color: accent });
  w.y += 22;
  if (doc.subject) w.paragraph(doc.subject, { size: 10.5, bold: true }, 3);
  if (doc.project) w.paragraph(`Bauvorhaben: ${doc.project}`, { size: 9.5, color: MUTED }, 3);
  w.y += 8;

  w.paragraph('Sehr geehrte Damen und Herren,');
  if (doc.intro?.trim()) w.paragraph(doc.intro.trim(), {}, 12);

  drawItems(w, doc, t, accent);
  drawTotals(w, doc, t, accent);
  for (const text of closingTexts(doc, t, c)) w.paragraph(text, {}, 9);

  drawFooters(w, c);

  if (opts.xml) {
    const profile = PROFILES[settings.profile];
    pdf.file(new TextEncoder().encode(opts.xml) as unknown as Buffer, {
      name: profile.fileName,
      type: 'text/xml',
      relationship: 'Alternative',
      description: 'Factur-X/ZUGFeRD invoice',
      creationDate: now,
      modifiedDate: now,
    } as Record<string, unknown>);
    (pdf as unknown as { appendXML(xml: string): void }).appendXML(
      facturXXmp({ fileName: profile.fileName, conformanceLevel: profile.conformanceLevel, version: profile.xmpVersion }),
    );
  }
  pdf.end();
  return result;
}
