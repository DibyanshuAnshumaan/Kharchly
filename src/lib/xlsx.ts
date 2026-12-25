// Writes a small .xlsx file without any outside code. An .xlsx is a zip of XML files.

/** The looks a cell can have. The numbers are places in the style list below. */
export const LOOK = { plain: 0, title: 1, head: 2, headRight: 3, date: 4, time: 5, money: 6, total: 7, share: 8, soft: 9, bold: 10, count: 11 } as const;
type Look = (typeof LOOK)[keyof typeof LOOK];
/** Text, a number, or a formula together with its answer, so every app shows it at once. */
export interface Cell { v: string | number | null; s?: Look; f?: string }
export interface Sheet { name: string; widths: number[]; rows: (Cell | null)[][]; /** Rows that stay put while scrolling. */ frozen?: number; /** Range with filter buttons. */ filter?: string; /** Prints upright instead of on its side. */ upright?: boolean }

const escape = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** 0 -> A, 26 -> AA */
export const column = (n: number): string => (n >= 26 ? column(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26));

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006';

/** Indian commas: lakhs and crores. Excel picks the first pattern whose condition fits. */
const RUPEES = escape('[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"##,##0.00');
const font = (size: number, color: string, bold = false) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Arial"/><family val="2"/></font>`;
const xf = (num: number, fontId: number, fill = 0, border = 0, align = '') => `<xf numFmtId="${num}" fontId="${fontId}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${align ? ` applyAlignment="1"><alignment ${align}/></xf>` : '/>'}`;
const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="4"><numFmt numFmtId="164" formatCode="${RUPEES}"/><numFmt numFmtId="165" formatCode="d mmm yyyy"/><numFmt numFmtId="166" formatCode="hh:mm"/><numFmt numFmtId="167" formatCode="0.0%"/></numFmts>`
  + `<fonts count="5">${font(11, '141619')}${font(18, '141619', true)}${font(11, 'FFFFFF', true)}${font(11, '141619', true)}${font(10, '5F6772')}</fonts>`
  + `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4F46E5"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF0FF"/><bgColor indexed="64"/></patternFill></fill></fills>`
  + `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF4F46E5"/></top><bottom/><diagonal/></border></borders>`
  + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="12">${[
    xf(0, 0), xf(0, 1), xf(0, 2, 2, 0, 'vertical="center"'), xf(0, 2, 2, 0, 'horizontal="right" vertical="center"'), xf(165, 0, 0, 0, 'horizontal="left"'), xf(166, 0, 0, 0, 'horizontal="left"'),
    xf(164, 0), xf(164, 3, 3, 1), xf(167, 0), xf(0, 4), xf(0, 3, 3, 1), xf(1, 0)].join('')}</cellXfs>`
  + `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function sheetXml({ widths, rows, frozen = 0, filter, upright }: Sheet): string {
  const data = rows.map((cells, r) => `<row r="${r + 1}">${cells.map((c, i) => {
    if (!c || ((c.v === null || c.v === '') && !c.s)) return '';
    const at = `r="${column(i)}${r + 1}" s="${c.s ?? 0}"`;
    if (c.v === null || c.v === '') return `<c ${at}/>`;
    if (c.f) return `<c ${at}><f>${escape(c.f)}</f><v>${c.v}</v></c>`;
    return typeof c.v === 'number' ? `<c ${at}><v>${c.v}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${escape(c.v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const pane = frozen ? `<pane ySplit="${frozen}" topLeftCell="A${frozen + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>` : '';
  return `${HEAD}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/>`
    + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${data}</sheetData>${filter ? `<autoFilter ref="${filter}"/>` : ''}`
    + `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${upright ? 'portrait' : 'landscape'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

export function makeXlsx(sheets: Sheet[], made: Date): Uint8Array<ArrayBuffer> {
  const ids = sheets.map((_, i) => i + 1);
  const names = sheets.flatMap((s, i) => (s.filter ? [`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${escape(s.name)}'!${s.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`] : []));
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${ids.map((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${escape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${names.length ? `<definedNames>${names.join('')}</definedNames>` : ''}</workbook>`],
    ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${PKG}/relationships">${ids.map((n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`).join('')}<Relationship Id="rId${ids.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ], made);
}

// ---------- zip ----------
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
export function crc32(bytes: Uint8Array): number { let c = 0xffffffff; for (const b of bytes) c = TABLE[(c ^ b) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** Files are stored as they are, without squeezing, so the share sheet can open in the same moment as the tap. */
function zip(files: [string, string][], made: Date): Uint8Array<ArrayBuffer> {
  const text = new TextEncoder();
  const time = (made.getHours() << 11) | (made.getMinutes() << 5) | (made.getSeconds() >> 1), date = ((made.getFullYear() - 1980) << 9) | ((made.getMonth() + 1) << 5) | made.getDate();
  const parts: Uint8Array[] = [], index: Uint8Array[] = [];
  let at = 0;
  for (const [name, body] of files) {
    const n = text.encode(name), data = text.encode(body), sum = crc32(data);
    const common = [0, 0, time, date]; // flags, stored, time, date
    const local = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); common.forEach((v, i) => local.setUint16(6 + i * 2, v, true));
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true); common.forEach((v, i) => entry.setUint16(8 + i * 2, v, true));
    for (const [v, o] of [[local, 14], [entry, 16]] as const) { v.setUint32(o, sum, true); v.setUint32(o + 4, data.length, true); v.setUint32(o + 8, data.length, true); v.setUint16(o + 12, n.length, true); }
    entry.setUint32(42, at, true);
    parts.push(new Uint8Array(local.buffer), n, data); index.push(new Uint8Array(entry.buffer), n);
    at += 30 + n.length + data.length;
  }
  const size = index.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  const all = [...parts, ...index, new Uint8Array(end.buffer)];
  const out = new Uint8Array(at + size + 22);
  let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}
