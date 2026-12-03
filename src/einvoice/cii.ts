/**
 * E-Rechnungs-XML in der Syntax UN/CEFACT Cross Industry Invoice (CII) D16B
 * nach EN 16931, wie sie ZUGFeRD 2.x / Factur-X 1.x und XRechnung (CII) verwenden.
 *
 * CII ist reihenfolgeempfindlich: Die Elemente müssen exakt in der Reihenfolge
 * des Schemas stehen. Bei Änderungen immer mit den Validatoren prüfen
 * (scripts/validate-samples.sh).
 */
import { calcTotals, centsToDecimal, decimal, formatDate, type Totals, type VatCategory } from '../domain/calc';
import { STORNO_TERMS, prepaidTax, retentionNote } from '../domain/labels';
import type { Company, Customer, Doc, EInvoiceProfile, Settings } from '../domain/types';

export const PROFILES: Record<EInvoiceProfile, { guideline: string; conformanceLevel: string; fileName: string; xmpVersion: string; businessProcess?: string }> = {
  en16931: {
    guideline: 'urn:cen.eu:en16931:2017',
    conformanceLevel: 'EN 16931',
    fileName: 'factur-x.xml',
    xmpVersion: '1.0',
  },
  xrechnung: {
    guideline: 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
    conformanceLevel: 'XRECHNUNG',
    fileName: 'xrechnung.xml',
    xmpVersion: '3.0',
    businessProcess: 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0',
  },
};

/** Texte zur Steuerbefreiung je Kategorie. */
export const EXEMPTION: Partial<Record<VatCategory, { reason: string; code?: string }>> = {
  E: { reason: 'Kein Ausweis von Umsatzsteuer, da Kleinunternehmer gemäß § 19 UStG' },
  AE: { reason: 'Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge)', code: 'VATEX-EU-AE' },
};

/** Belegart nach UNTDID 1001. */
export function typeCode(doc: Doc): string {
  if (doc.invoiceType === 'storno') return '381'; // Gutschrift / Storno, Beträge positiv
  if (doc.invoiceType === 'abschlag') return '326'; // Teilrechnung
  return '380';
}

// ---------- kleiner XML-Schreiber ----------

type Attrs = Record<string, string>;
type Node = string | null | undefined | false;

const esc = (s: string): string =>
  s
    // in XML 1.0 unzulässige Steuerzeichen entfernen
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Element mit Kindelementen; entfällt ganz, wenn es keine Kinder hat. */
function el(name: string, children: Node[], attrs?: Attrs): string | null {
  const inner = children.filter(Boolean).join('');
  if (!inner) return null;
  return `<${name}${attrStr(attrs)}>${inner}</${name}>`;
}

/** Element mit Textinhalt; entfällt, wenn der Text leer ist. */
function txt(name: string, value: string | undefined | null, attrs?: Attrs): string | null {
  const v = value?.trim();
  if (!v) return null;
  return `<${name}${attrStr(attrs)}>${esc(v)}</${name}>`;
}

function attrStr(attrs?: Attrs): string {
  return attrs ? Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('') : '';
}

const date102 = (iso: string): string => iso.slice(0, 10).replace(/-/g, '');
const dateEl = (name: string, iso: string | undefined, ns = 'udt'): string | null =>
  iso ? el(name, [txt(`${ns}:DateTimeString`, date102(iso), { format: '102' })]) : null;
const amount = (name: string, cents: number, attrs?: Attrs): string => txt(name, centsToDecimal(cents), attrs)!;
const percent = (n: number): string => decimal(n, 2);
const cleanIban = (s: string): string => s.replace(/\s/g, '').toUpperCase();

// ---------- Bausteine ----------

function address(a: { street: string; zip: string; city: string; country: string }): string | null {
  const lines = a.street.split('\n').map((l) => l.trim()).filter(Boolean);
  return el('ram:PostalTradeAddress', [
    txt('ram:PostcodeCode', a.zip),
    txt('ram:LineOne', lines[0]),
    txt('ram:LineTwo', lines[1]),
    txt('ram:LineThree', lines.slice(2).join(', ')),
    txt('ram:CityName', a.city),
    txt('ram:CountryID', (a.country || 'DE').toUpperCase()),
  ]);
}

function seller(c: Company): string | null {
  const vatId = c.vatId?.replace(/\s/g, '').toUpperCase();
  return el('ram:SellerTradeParty', [
    // BR-CO-26: ohne USt-IdNr. braucht der Verkäufer eine Kennung (BT-29); dafür dient die Steuernummer.
    !vatId && txt('ram:ID', c.taxNumber),
    txt('ram:Name', c.name),
    el('ram:DefinedTradeContact', [
      txt('ram:PersonName', c.contactName || c.name),
      el('ram:TelephoneUniversalCommunication', [txt('ram:CompleteNumber', c.phone)]),
      el('ram:EmailURIUniversalCommunication', [txt('ram:URIID', c.email)]),
    ]),
    address(c),
    el('ram:URIUniversalCommunication', [txt('ram:URIID', c.email, { schemeID: 'EM' })]),
    // Reihenfolge laut Schematron unerheblich, üblich ist FC vor VA
    el('ram:SpecifiedTaxRegistration', [txt('ram:ID', c.taxNumber, { schemeID: 'FC' })]),
    el('ram:SpecifiedTaxRegistration', [txt('ram:ID', vatId, { schemeID: 'VA' })]),
  ]);
}

function buyer(k: Customer): string | null {
  return el('ram:BuyerTradeParty', [
    txt('ram:ID', k.number),
    txt('ram:Name', k.name),
    el('ram:DefinedTradeContact', [txt('ram:PersonName', k.addition)]),
    address(k),
    el('ram:URIUniversalCommunication', [txt('ram:URIID', k.email, { schemeID: 'EM' })]),
    el('ram:SpecifiedTaxRegistration', [txt('ram:ID', k.vatId?.replace(/\s/g, '').toUpperCase(), { schemeID: 'VA' })]),
  ]);
}

function tradeTaxRef(category: VatCategory, rate: number, name = 'ram:ApplicableTradeTax'): string {
  return el(name, [txt('ram:TypeCode', 'VAT'), txt('ram:CategoryCode', category), txt('ram:RateApplicablePercent', percent(rate))])!;
}

function lineItems(t: Totals): string[] {
  return t.lines.map((l, i) => {
    const it = l.item;
    return el('ram:IncludedSupplyChainTradeLineItem', [
      el('ram:AssociatedDocumentLineDocument', [txt('ram:LineID', String(i + 1))]),
      el('ram:SpecifiedTradeProduct', [txt('ram:Name', it.title), txt('ram:Description', it.description)]),
      el('ram:SpecifiedLineTradeAgreement', [
        el('ram:NetPriceProductTradePrice', [txt('ram:ChargeAmount', decimal(it.unitPrice, 4))]),
      ]),
      el('ram:SpecifiedLineTradeDelivery', [txt('ram:BilledQuantity', decimal(it.quantity, 4), { unitCode: it.unit })]),
      el('ram:SpecifiedLineTradeSettlement', [
        tradeTaxRef(l.category, l.rate),
        l.discount !== 0 &&
          el('ram:SpecifiedTradeAllowanceCharge', [
            el('ram:ChargeIndicator', [txt('udt:Indicator', 'false')]),
            txt('ram:CalculationPercent', percent(it.discountPercent ?? 0)),
            amount('ram:BasisAmount', l.gross),
            amount('ram:ActualAmount', l.discount),
            txt('ram:Reason', 'Rabatt'),
          ]),
        el('ram:SpecifiedTradeSettlementLineMonetarySummation', [amount('ram:LineTotalAmount', l.net)]),
      ]),
    ])!;
  });
}

/** Zahlungsbedingungen als Text; im XRechnung-Profil Skonto zusätzlich maschinenlesbar. */
export function paymentTermsText(doc: Doc, t: Totals): string {
  if (doc.invoiceType === 'storno') return STORNO_TERMS;
  const parts: string[] = [];
  if (doc.dueDate) parts.push(`Zahlbar bis ${formatDate(doc.dueDate)} ohne Abzug.`);
  if (doc.skontoPercent && doc.skontoDays && t.due > 0) {
    parts.push(`Bei Zahlung innerhalb von ${doc.skontoDays} Tagen ${decimal(doc.skontoPercent, 2).replace('.', ',')} % Skonto.`);
  }
  let text = parts.join(' ');
  // Maschinenlesbare Skonto-Zeile nach XRechnung (BR-DE-18); viele Empfängersysteme lesen sie auch aus ZUGFeRD.
  if (doc.skontoPercent && doc.skontoDays && t.due > 0) {
    text += `\n#SKONTO#TAGE=${doc.skontoDays}#PROZENT=${doc.skontoPercent.toFixed(2)}#\n`;
  }
  return text;
}

// ---------- Dokument ----------

export function buildCii(doc: Doc, settings: Settings): string {
  const profile = PROFILES[settings.profile];
  const t = calcTotals(doc);
  const c = settings.company;
  const k = doc.customer;
  const notes: string[] = [];
  if (doc.subject) notes.push(doc.subject);
  if (doc.invoiceType === 'abschlag') notes.push('Abschlagsrechnung');
  if (doc.invoiceType === 'schluss') notes.push('Schlussrechnung');
  if (doc.prepaid?.length) {
    notes.push(
      'Abzüglich Abschlagsrechnungen: ' +
        doc.prepaid
          .map(
            (p) =>
              `${p.number} vom ${formatDate(p.date)}, Rechnungsbetrag brutto ${centsToDecimal(p.gross)} EUR` +
              (p.tax !== undefined ? ` (netto ${centsToDecimal(p.gross - p.tax)} EUR, Umsatzsteuer ${centsToDecimal(p.tax)} EUR)` : '') +
              `, erhaltene Zahlung ${centsToDecimal(p.paid)} EUR` +
              (p.tax !== undefined && p.paid !== p.gross && p.paid > 0 ? ` (darin Umsatzsteuer ${centsToDecimal(prepaidTax(p))} EUR)` : ''),
          )
          .join('; '),
    );
  }
  const retention = retentionNote(doc, settings.retentionNoteAlways);
  if (retention) notes.push(retention);
  const terms = paymentTermsText(doc, t);
  const isPeriod = !!doc.serviceFrom && !!doc.serviceTo && doc.serviceTo !== doc.serviceFrom;

  const xml = el(
    'rsm:CrossIndustryInvoice',
    [
      el('rsm:ExchangedDocumentContext', [
        el('ram:BusinessProcessSpecifiedDocumentContextParameter', [txt('ram:ID', profile.businessProcess)]),
        el('ram:GuidelineSpecifiedDocumentContextParameter', [txt('ram:ID', profile.guideline)]),
      ]),
      el('rsm:ExchangedDocument', [
        txt('ram:ID', doc.number),
        txt('ram:TypeCode', typeCode(doc)),
        dateEl('ram:IssueDateTime', doc.date),
        ...notes.map((n) => el('ram:IncludedNote', [txt('ram:Content', n)])),
      ]),
      el('rsm:SupplyChainTradeTransaction', [
        ...lineItems(t),
        el('ram:ApplicableHeaderTradeAgreement', [
          txt('ram:BuyerReference', k.buyerReference),
          seller(c),
          buyer(k),
          el('ram:BuyerOrderReferencedDocument', [txt('ram:IssuerAssignedID', doc.orderReference)]),
          el('ram:ContractReferencedDocument', [txt('ram:IssuerAssignedID', doc.contractReference)]),
          doc.project && el('ram:SpecifiedProcuringProject', [txt('ram:ID', doc.project), txt('ram:Name', 'Projekt')]),
        ]),
        // BT-72: Leistungsdatum; bei einem Zeitraum dessen Ende (der Zeitraum selbst steht in BG-14)
        el('ram:ApplicableHeaderTradeDelivery', [
          el('ram:ActualDeliverySupplyChainEvent', [dateEl('ram:OccurrenceDateTime', (isPeriod ? doc.serviceTo : doc.serviceFrom) ?? doc.date)]),
        ]),
        el('ram:ApplicableHeaderTradeSettlement', [
          txt('ram:PaymentReference', doc.number),
          txt('ram:InvoiceCurrencyCode', 'EUR'),
          el('ram:SpecifiedTradeSettlementPaymentMeans', [
            txt('ram:TypeCode', '58'),
            el('ram:PayeePartyCreditorFinancialAccount', [
              txt('ram:IBANID', cleanIban(c.iban)),
              txt('ram:AccountName', c.accountHolder || c.name),
            ]),
            el('ram:PayeeSpecifiedCreditorFinancialInstitution', [txt('ram:BICID', c.bic?.replace(/\s/g, '').toUpperCase())]),
          ]),
          ...t.groups.map((g) =>
            el('ram:ApplicableTradeTax', [
              amount('ram:CalculatedAmount', g.tax),
              txt('ram:TypeCode', 'VAT'),
              txt('ram:ExemptionReason', EXEMPTION[g.category]?.reason),
              amount('ram:BasisAmount', g.basis),
              txt('ram:CategoryCode', g.category),
              txt('ram:ExemptionReasonCode', EXEMPTION[g.category]?.code),
              txt('ram:RateApplicablePercent', percent(g.rate)),
            ]),
          ),
          isPeriod &&
            el('ram:BillingSpecifiedPeriod', [dateEl('ram:StartDateTime', doc.serviceFrom), dateEl('ram:EndDateTime', doc.serviceTo)]),
          ...t.groups
            .filter((g) => g.allowance !== 0)
            .map((g) =>
              el('ram:SpecifiedTradeAllowanceCharge', [
                el('ram:ChargeIndicator', [txt('udt:Indicator', 'false')]),
                txt('ram:CalculationPercent', percent(doc.discountPercent ?? 0)),
                amount('ram:BasisAmount', g.lineNet),
                amount('ram:ActualAmount', g.allowance),
                txt('ram:Reason', 'Nachlass'),
                tradeTaxRef(g.category, g.rate, 'ram:CategoryTradeTax'),
              ]),
            ),
          el('ram:SpecifiedTradePaymentTerms', [
            // nicht kürzen: die Skonto-Zeile muss mit einem Zeilenumbruch enden (BR-DE-18);
            // ein leeres Element wäre unzulässig (PEPPOL-EN16931-R008)
            terms.trim() ? `<ram:Description>${esc(terms)}</ram:Description>` : null,
            dateEl('ram:DueDateDateTime', doc.dueDate),
          ]),
          el('ram:SpecifiedTradeSettlementHeaderMonetarySummation', [
            amount('ram:LineTotalAmount', t.lineTotal),
            t.allowanceTotal !== 0 && amount('ram:AllowanceTotalAmount', t.allowanceTotal),
            amount('ram:TaxBasisTotalAmount', t.net),
            amount('ram:TaxTotalAmount', t.tax, { currencyID: 'EUR' }),
            amount('ram:GrandTotalAmount', t.gross),
            t.prepaid !== 0 && amount('ram:TotalPrepaidAmount', t.prepaid),
            amount('ram:DuePayableAmount', t.due),
          ]),
          // BG-3: Verweis auf die stornierte Rechnung. Das CII-Schema D16B erlaubt hier nur einen
          // Verweis; abgezogene Abschlagsrechnungen stehen deshalb im Freitext (BT-22), wie es
          // das BMF-Schreiben vom 15.10.2026 für Schlussrechnungen vorsieht.
          doc.precedingNumber &&
            el('ram:InvoiceReferencedDocument', [
              txt('ram:IssuerAssignedID', doc.precedingNumber),
              dateEl('ram:FormattedIssueDateTime', doc.precedingDate, 'qdt'),
            ]),
        ]),
      ]),
    ],
    {
      'xmlns:rsm': 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
      'xmlns:qdt': 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100',
      'xmlns:ram': 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
      'xmlns:udt': 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
    },
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n${xml}\n`;
}
