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
import { STORNO_TERMS, docTitle, formatDateLong, prepaidTax, retentionNote } from '../domain/labels';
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
/**
 * Stornorechnung: Mengen und Beträge erscheinen im PDF mit Minuszeichen. In der E-Rechnung bleiben sie
 * positiv, dort sagt die Belegart 381 (Gutschrift), dass der Betrag zurückgenommen wird.
 */
let negate = false;
const money = (n: number, withSymbol = true): string => {
  const v = negate ? -n : n;
  return v < 0 ? `−${formatMoney(-v, withSymbol)}` : formatMoney(v, withSymbol);
};
const quantity = (n: number): string => (negate && n > 0 ? `−${formatNumber(n)}` : formatNumber(n));

const isFigure = (s: string): boolean => /^[−(-]?[\d.]+(,\d+)?( ?[€%])?\)?$/.test(s.trim());

/** Brief-Layout: Der Text endet bei 140 mm, rechts daneben steht ab 156 mm die Spalte mit den eigenen Angaben. */
const BRIEF_RIGHT = 140 * MM;
const SIDE_X = 157 * MM;
const SIDE_W = PAGE_W - 6 * MM - SIDE_X;

class Writer {
  y = TOP;
  /** Rechter Rand und Unterkante des Textbereichs (im Brief-Layout schmaler bzw. tiefer) */
  right = RIGHT;
  bottom = BOTTOM;
  constructor(readonly pdf: Pdf) {}

  get width(): number {
    return this.right - LEFT;
  }

  private apply(o: TextOpts): void {
    this.pdf.font(o.bold ? 'bold' : 'regular').fontSize(o.size ?? 9.5).fillColor(o.color ?? TEXT);
  }

  height(text: string, o: TextOpts = {}): number {
    this.apply(o);
    const s = clean(text);
    return this.pdf.heightOfString(s, { width: o.width ?? this.width, lineGap: o.lineGap ?? 1.5, features: features(s) });
  }

  /** Text an fester Stelle; verändert die Schreibposition nicht. */
  at(text: string, x: number, y: number, o: TextOpts = {}): number {
    this.apply(o);
    const s = clean(text);
    const width = o.width ?? this.width;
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

  rule(y: number, x1 = LEFT, x2 = this.right, color = LINE, width = 0.5): void {
    this.pdf.moveTo(x1, y).lineTo(x2, y).lineWidth(width).strokeColor(color).stroke();
  }

  /** Sorgt für genügend Platz; liefert true, wenn eine neue Seite begonnen wurde. */
  ensure(h: number): boolean {
    if (this.y + h <= this.bottom) return false;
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

function columns(showVat: boolean, w: Writer): Column[] {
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
    { key: 'text', label: 'Bezeichnung', x: LEFT + posW, width: w.width - posW - fixedW, align: 'left' },
  ];
  let x = LEFT + posW + (w.width - posW - fixedW) + gap;
  for (const [key, label, width, align] of fixed) {
    cols.push({ key, label, x, width, align });
    x += width + gap;
  }
  return cols;
}

function drawTableHead(w: Writer, cols: Column[], accent: string): void {
  for (const c of cols) w.at(c.label, c.x, w.y, { size: 8, bold: true, color: accent, width: c.width, align: c.align });
  w.y += 13;
  w.rule(w.y, LEFT, w.right, accent, 0.8);
  w.y += 5;
}

function drawItems(w: Writer, doc: Doc, t: Totals, accent: string): void {
  const showVat = doc.vatMode === 'standard' && t.groups.length > 1;
  const cols = columns(showVat, w);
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
    const discText = l.discount ? `abzüglich ${percentText(it.discountPercent ?? 0)} Rabatt: ${money(-l.discount)}` : '';
    const discH = discText ? w.height(discText, { size: 8.5, width: textCol.width }) + 1.5 : 0;
    const rowH = titleH + descH + discH;
    if (w.ensure(rowH + 8)) drawTableHead(w, cols, accent);

    const y = w.y;
    const color = optional ? MUTED : TEXT;
    w.at(optional ? '–' : String(++pos), col('pos').x, y, { width: col('pos').width, color });
    w.at(title, textCol.x, y, { bold: true, width: textCol.width, color });
    if (it.description) w.at(it.description, textCol.x, y + titleH + 1.5, { size: 8.5, width: textCol.width, color: MUTED });
    if (discText) w.at(discText, textCol.x, y + titleH + descH + 1.5, { size: 8.5, width: textCol.width, color: MUTED });
    w.at(quantity(it.quantity), col('qty').x, y, { width: col('qty').width, align: 'right', color });
    w.at(UNITS[it.unit] ?? it.unit, col('unit').x, y, { width: col('unit').width, color });
    w.at(price(it.unitPrice), col('price').x, y, { width: col('price').width, align: 'right', color });
    if (showVat) w.at(percentText(l.rate), col('vat').x, y, { width: col('vat').width, align: 'right', color });
    w.at(optional ? `(${money(l.net, false)})` : money(l.net, false), col('total').x, y, { width: col('total').width, align: 'right', color });
    w.y = y + rowH + 5;
    w.rule(w.y - 1);
    w.y += 4;
  });
}

function drawTotals(w: Writer, doc: Doc, t: Totals, accent: string, brief = false): void {
  type Row = { label: string; value: string; bold?: boolean; ruleAbove?: boolean; small?: string };
  const rows: Row[] = [];
  const noVat = doc.vatMode !== 'standard';
  if (t.allowanceTotal) {
    rows.push({ label: 'Zwischensumme', value: money(t.lineTotal) });
    rows.push({ label: `Nachlass ${percentText(doc.discountPercent ?? 0)}`, value: `${money(-t.allowanceTotal)}` });
  }
  if (noVat) {
    rows.push({ label: 'Gesamtbetrag', value: money(t.gross), bold: true, ruleAbove: !!t.allowanceTotal });
  } else {
    // Im Brief-Layout steht der Nettobetrag bei einer einzigen Position schon direkt darüber.
    if (!brief || doc.items.filter((i) => !i.optional).length > 1 || t.allowanceTotal) rows.push({ label: 'Nettobetrag', value: money(t.net) });
    for (const g of t.groups) {
      const basis = t.groups.length > 1 ? ` auf ${money(g.basis)}` : '';
      rows.push({ label: `${brief ? `${percentText(g.rate)} Mehrwertsteuer` : `Umsatzsteuer ${percentText(g.rate)}`}${basis}`, value: money(g.tax), ruleAbove: brief && g === t.groups[0] });
    }
    const totalLabel = doc.kind === 'rechnung' ? (brief ? 'Rechnungsbetrag brutto' : 'Rechnungsbetrag') : brief ? 'Gesamtbetrag brutto' : 'Gesamtbetrag';
    rows.push({ label: totalLabel, value: money(t.gross), bold: true, ruleAbove: true });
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

  const bw = brief ? w.width : Math.min(w.width, doc.prepaid?.length ? 330 : 250);
  const bx = w.right - bw;
  const ruleColor = brief ? TEXT : accent;
  const valueW = 86;
  const labelW = bw - valueW - 6;
  const heights = rows.map((r) => w.height(r.label, { width: labelW, bold: r.bold }) + (r.small ? w.height(r.small, { width: labelW, size: 8 }) + 1 : 0));
  w.ensure(heights.reduce((s, h) => s + h + 6, 12));
  w.y += 4;
  rows.forEach((r, i) => {
    if (r.ruleAbove) {
      w.rule(w.y, bx, w.right, ruleColor, brief ? 0.6 : 0.8);
      w.y += brief ? 9 : 5;
    }
    const size = brief ? 10 : r.bold ? 10.5 : 9.5;
    const h = w.at(r.label, bx, w.y, { width: labelW, bold: r.bold, size });
    if (r.small) w.at(r.small, bx, w.y + h + 1, { width: labelW, size: 8, color: MUTED });
    w.at(r.value, w.right - valueW, w.y, { width: valueW, align: 'right', bold: r.bold, size });
    w.y += heights[i]! + (brief ? 9 : 5);
  });
  w.y += 10;
}

function closingTexts(doc: Doc, t: Totals, settings: Settings): string[] {
  const c = settings.company;
  const brief = settings.layout === 'brief';
  const out: string[] = [];
  const isInvoice = doc.kind === 'rechnung';
  if (doc.vatMode === 'kleinunternehmer') out.push(`${EXEMPTION.E!.reason}.`);
  if (doc.vatMode === 'reverse-charge') out.push('Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge).');
  // Brief-Layout: erst der Dank, dann die Zahlungsbitte, ohne Grußformel (wie in den bisherigen Rechnungen).
  if (brief && doc.outro?.trim()) out.push(doc.outro.trim());
  if (brief && isInvoice && doc.invoiceType !== 'storno' && t.due > 0) {
    const what = t.prepaid ? `Restbetrag von ${formatMoney(t.due)}` : 'Rechnungsbetrag';
    let s = `Bitte überweisen Sie den ${what}${doc.dueDate ? ` bis zum ${formatDate(doc.dueDate)}` : ''} auf das angegebene Konto.`;
    if (doc.skontoPercent && doc.skontoDays) {
      s += ` Bei Zahlung innerhalb von ${doc.skontoDays} Tagen ab Rechnungsdatum gewähre ich ${percentText(doc.skontoPercent)} Skonto (${formatMoney(t.skonto)}), es sind dann ${formatMoney(t.due - t.skonto)} zu zahlen.`;
    }
    out.push(s);
  }
  if (!brief && isInvoice && doc.invoiceType !== 'storno' && t.due > 0) {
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
  if (brief) return out; // der Aufbewahrungshinweis steht in der Spalte rechts
  const retention = retentionNote(doc, settings.retentionNoteAlways);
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
    w.rule(y, LEFT, RIGHT);
    cols.forEach((lines, n) => {
      w.at(lines.map((l) => l.trim()).filter(Boolean).join('\n'), LEFT + n * colW, y + 6, { size: 7, color: MUTED, width: colW - 8, lineGap: 1 });
    });
    if (range.count > 1) {
      w.at(`Seite ${i + 1} von ${range.count}`, LEFT, y - 12, { size: 7, color: MUTED, align: 'right', width: WIDTH });
    }
  }
}

// ---------- Brief-Layout ----------

/** Kopf im Brief-Layout: Briefkopf über die ganze Breite, Anschrift, Titelzeile mit Ort und Datum. */
function drawBriefHeader(w: Writer, doc: Doc, c: Company, accent: string): void {
  const { pdf } = w;
  let drawn = false;
  if (c.logo) {
    try {
      pdf.image(c.logo, LEFT, 10 * MM, { fit: [PAGE_W - 8 * MM - LEFT, 36 * MM], valign: 'center' });
      drawn = true;
    } catch {
      /* unlesbarer Briefkopf wird durch den Namen ersetzt */
    }
  }
  if (!drawn) w.at(c.name, LEFT, 24 * MM, { size: 20, bold: true, color: accent, width: WIDTH });

  // Falz- und Lochmarken am linken Rand
  for (const y of [105, 148.5, 210]) w.rule(y * MM, 4 * MM, 9 * MM, LINE, 0.4);

  const sender = [c.name, c.street.split('\n')[0], `${c.country === 'DE' ? 'D-' : ''}${c.zip} ${c.city}`].filter(Boolean).join('  •  ');
  w.at(sender, LEFT, 45.5 * MM, { size: 7.5, width: 110 * MM });
  let y = 53 * MM;
  for (const line of addressLines(doc.customer)) y += w.at(line, LEFT, y, { size: 10.5, bold: true, width: 85 * MM }) + 1.5;

  const isInvoice = doc.kind === 'rechnung';
  const title = docTitle(doc).toUpperCase();
  const ty = Math.max(y + 10 * MM, 97 * MM);
  const heading = `${title} ${doc.number || '(Entwurf)'}`;
  const date = `${c.place || c.city}, ${formatDateLong(doc.date)}`;
  pdf.font('bold').fontSize(11);
  const headingW = pdf.widthOfString(clean(heading));
  pdf.font('regular').fontSize(10);
  const dateW = pdf.widthOfString(clean(date)) + 1;
  // Ort und Datum stehen wie bisher neben dem Titel; reicht der Platz nicht, rücken sie nach rechts oder in die nächste Zeile.
  let dx = Math.max(LEFT + 64 * MM, LEFT + headingW + 14);
  let dy = ty + 0.6;
  if (dx + dateW > w.right) dx = w.right - dateW;
  if (dx < LEFT + headingW + 14) {
    dx = LEFT;
    dy = ty + 17;
  }
  w.at(heading, LEFT, ty, { size: 11, bold: true, width: w.width });
  w.at(date, dx, dy, { size: 10, width: dateW + 2 });
  w.y = (dx === LEFT ? ty + 17 : ty) + 13 * MM;

  // Angaben zum Beleg als ruhiger Textblock
  const lines: string[] = [];
  if (doc.project) lines.push(`BV: ${doc.project}`);
  if (isInvoice && doc.serviceFrom) {
    const period = doc.serviceTo && doc.serviceTo !== doc.serviceFrom;
    lines.push(period ? `Leistungszeitraum ${formatDate(doc.serviceFrom)} bis ${formatDate(doc.serviceTo)}` : `Leistungsdatum ${formatDate(doc.serviceFrom)}`);
  }
  if (!isInvoice && doc.dueDate) lines.push(`Gültig bis ${formatDate(doc.dueDate)}`);
  if (doc.customer.number) lines.push(`Kundennummer ${doc.customer.number}`);
  if (doc.orderReference) lines.push(`Ihre Bestellung: ${doc.orderReference}`);
  if (doc.contractReference) lines.push(`Vertrag: ${doc.contractReference}`);
  if (doc.customer.buyerReference) lines.push(`Leitweg-ID: ${doc.customer.buyerReference}`);
  if (doc.customer.vatId) lines.push(`Ihre USt-IdNr.: ${doc.customer.vatId}`);
  if (doc.precedingNumber) lines.push(`Zu Rechnung ${doc.precedingNumber}${doc.precedingDate ? ` vom ${formatDate(doc.precedingDate)}` : ''}`);
  if (doc.subject) w.paragraph(doc.subject, { size: 10, bold: true }, 4);
  for (const line of lines) w.paragraph(line, { size: 10 }, 2.5);
  w.y += 9;
}

/** Spalte rechts auf der ersten Seite: eigene Angaben, Bank, Steuer, Aufbewahrungshinweis. */
function drawSidebar(w: Writer, doc: Doc, settings: Settings, accent: string): void {
  const c = settings.company;
  let y = 93 * MM;
  const block = (text: string, o: TextOpts = {}, gap = 0, wrap = false): void => {
    if (!text.trim()) return;
    let size = o.size ?? 7.8;
    if (!wrap) {
      // Zeilen wie IBAN oder E-Mail sollen nicht umbrechen: lieber die Schrift des Blocks etwas verkleinern.
      const widest = (): number => {
        w.pdf.font('regular').fontSize(size);
        return Math.max(...clean(text).split('\n').map((line) => w.pdf.widthOfString(line)));
      };
      while (size > 6.6 && widest() > SIDE_W - 1) size -= 0.2;
      // Passt eine Zeile auch verkleinert nicht (z. B. eine lange Berufsbezeichnung), wird doch umbrochen.
      if (widest() > SIDE_W - 1) {
        size = o.size ?? 7.8;
        wrap = true;
      }
    }
    y += w.at(text, SIDE_X, y, { color: MUTED, width: wrap ? SIDE_W : SIDE_W + 30, lineGap: 1.2, ...o, size }) + gap;
  };
  const join = (lines: (string | undefined | false)[]): string => lines.filter(Boolean).join('\n');
  block(c.name, { size: 10, color: accent }, 3, true);
  block(join([c.tagline, c.contactName !== c.name && c.contactName, ...c.street.split('\n'), `${c.country === 'DE' ? 'D-' : ''}${c.zip} ${c.city}`]), {}, 4);
  block(join([c.mobile && `M  ${c.mobile}`, c.phone && `T  ${c.phone}`, c.fax && `F  ${c.fax}`]), {}, 8);
  block(c.email ? `E  ${c.email}` : '', {}, 8);
  block(c.website ?? '', { size: 8.5, color: accent }, 10);
  block(join(['Bankverbindung', c.bankName, c.accountHolder && c.accountHolder !== c.name && `Inh. ${c.accountHolder}`]), {}, 6);
  block(join([c.iban && `IBAN ${formatIban(c.iban)}`, c.bic && `BIC ${c.bic}`]), {}, 16);
  block(join([c.taxOffice, c.taxNumber && `Steuer Nr. ${c.taxNumber}`, c.vatId && `USt-IdNr. ${c.vatId}`, c.registration]), {}, 10);
  block(retentionNote(doc, settings.retentionNoteAlways) ?? '', {}, 0, true);
}

/**
 * Positionen im Brief-Layout: Text links, Betrag rechts, ohne Tabellenkopf. Menge und Einzelpreis
 * stehen als Rechenzeile darunter (z. B. "39,25 Std. × 78,00 €"), wenn es nicht einfach eine Pauschale ist.
 */
function drawBriefItems(w: Writer, doc: Doc, t: Totals): void {
  const showVat = doc.vatMode === 'standard' && t.groups.length > 1;
  const amountW = 82;
  const textW = w.width - amountW - 10;
  const all = calcTotals({ ...doc, items: doc.items.map((i) => ({ ...i, optional: false })) }).lines;
  all.forEach((l, index) => {
    const it = doc.items[index]!;
    const optional = !!it.optional;
    const color = optional ? MUTED : TEXT;
    const sub: string[] = [];
    if (it.description) sub.push(it.description);
    if (it.quantity !== 1 || !['LS', 'C62'].includes(it.unit)) sub.push(`${quantity(it.quantity)} ${UNITS[it.unit] ?? it.unit} × ${price(it.unitPrice)} €`);
    if (l.discount) sub.push(`abzüglich ${percentText(it.discountPercent ?? 0)} Rabatt: ${money(-l.discount)}`);
    if (showVat) sub.push(`${percentText(l.rate)} Mehrwertsteuer`);
    const title = optional ? `${it.title} (optional)` : it.title;
    const titleH = w.height(title, { size: 10, width: textW });
    const subText = sub.join('\n');
    const subH = subText ? w.height(subText, { size: 9, width: textW }) + 2 : 0;
    w.ensure(titleH + subH + 10);
    const y = w.y;
    w.at(title, LEFT, y, { size: 10, width: textW, color });
    if (subText) w.at(subText, LEFT, y + titleH + 2, { size: 9, width: textW, color: MUTED });
    // Der Betrag steht wie in den bisherigen Rechnungen auf der letzten Zeile der Position.
    const amount = optional ? `(${money(l.net)})` : money(l.net);
    w.at(amount, w.right - amountW, y + titleH + subH - w.height('0', { size: 10 }), { size: 10, width: amountW, align: 'right', color });
    w.y = y + titleH + subH + 10;
  });
  w.y += 6;
}

function drawBriefPageNumbers(w: Writer): void {
  const { pdf } = w;
  const range = pdf.bufferedPageRange();
  if (range.count < 2) return;
  for (let i = 0; i < range.count; i++) {
    pdf.switchToPage(range.start + i);
    pdf.page.margins.bottom = 0;
    w.at(`Seite ${i + 1} von ${range.count}`, LEFT, PAGE_H - 13 * MM, { size: 7, color: MUTED, width: WIDTH, align: 'right' });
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
  negate = doc.invoiceType === 'storno';
  const title = docTitle(doc);
  const now = new Date();

  const pdf: Pdf = new PDFDocument({
    size: 'A4',
    margins: { top: TOP, bottom: settings.layout === 'brief' ? 18 * MM : PAGE_H - BOTTOM, left: LEFT, right: PAGE_W - RIGHT },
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
  if (settings.layout === 'brief') {
    w.right = BRIEF_RIGHT;
    w.bottom = PAGE_H - 20 * MM;
    drawBriefHeader(w, doc, c, accent);
    drawSidebar(w, doc, settings, accent);
    // Ohne Anrede beginnt die Einleitung als eigener Satz, also mit großem Anfangsbuchstaben.
    const intro = doc.intro?.trim();
    if (intro) w.paragraph(intro.charAt(0).toUpperCase() + intro.slice(1), { size: 10 }, 12);
    drawBriefItems(w, doc, t);
    drawTotals(w, doc, t, accent, true);
    w.y += 22;
    for (const text of closingTexts(doc, t, settings)) w.paragraph(text, { size: 10 }, 16);
    drawBriefPageNumbers(w);
  } else {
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
    for (const text of closingTexts(doc, t, settings)) w.paragraph(text, {}, 9);

    drawFooters(w, c);
  }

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
