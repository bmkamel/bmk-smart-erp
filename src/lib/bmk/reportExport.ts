export type ExportDirection = "ltr" | "rtl";
const encoder = new TextEncoder();

function xmlText(value: string) {
  const valid = Array.from(value)
    .filter((char) => {
      const code = char.codePointAt(0)!;
      return (
        code === 9 ||
        code === 10 ||
        code === 13 ||
        (code >= 0x20 && code <= 0xd7ff) ||
        (code >= 0xe000 && code <= 0xfffd) ||
        (code >= 0x10000 && code <= 0x10ffff)
      );
    })
    .join("");
  return valid
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnName(index: number) {
  let value = index + 1;
  let name = "";
  while (value) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function excelNumber(value: string) {
  if (!/^[+-]?(?:\d+)(?:\.\d+)?$/.test(value)) return false;
  const digits = value.replace(/^[+-]/, "").replace(".", "").replace(/^0+/, "");
  return digits.length <= 15 && Number.isFinite(Number(value));
}

function worksheetXml(
  title: string,
  headers: string[],
  rows: string[][],
  numericColumns: Set<number>,
  direction: ExportDirection,
) {
  const maxRows = 1_048_576 - 2;
  if (!headers.length || headers.length > 16_384 || rows.length > maxRows) {
    throw new Error("Report exceeds Excel worksheet limits");
  }
  if (rows.some((row) => row.length !== headers.length)) {
    throw new Error("Report rows must match the header count");
  }
  if (
    title.length > 32_767 ||
    headers.some((value) => value.length > 32_767) ||
    rows.some((row) => row.some((value) => value.length > 32_767))
  ) {
    throw new Error("Report cell exceeds Excel text limits");
  }
  const lastColumn = columnName(headers.length - 1);
  const lastRow = rows.length + 2;
  const textCell = (ref: string, value: string) =>
    `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
  const record = (values: string[], rowNumber: number) =>
    `<row r="${rowNumber}">${values
      .map((value, column) => {
        const ref = `${columnName(column)}${rowNumber}`;
        return numericColumns.has(column) && excelNumber(value)
          ? `<c r="${ref}"><v>${value}</v></c>`
          : textCell(ref, value);
      })
      .join("")}</row>`;
  const body = [
    `<row r="1">${textCell("A1", title)}</row>`,
    record(headers, 2),
    ...rows.map((row, index) => record(row, index + 3)),
  ].join("");
  const filter = rows.length ? `<autoFilter ref="A2:${lastColumn}${lastRow}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastColumn}${lastRow}"/><sheetViews><sheetView workbookViewId="0"${direction === "rtl" ? ' rightToLeft="1"' : ""}><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData>${body}</sheetData>${filter}</worksheet>`;
}

function joinBytes(parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff]!;
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(entries: Array<{ name: string; contents: string }>) {
  const localRecords: Uint8Array[] = [];
  const centralRecords: Uint8Array[] = [];
  let localOffset = 0;
  let centralSize = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const contents = encoder.encode(entry.contents);
    if (contents.length > 0xffffffff) throw new Error("Workbook entry is too large");
    const crc = crc32(contents);
    const local = new Uint8Array(30);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(12, 0x21, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, contents.length, true);
    localView.setUint32(22, contents.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    localRecords.push(local, name, contents);
    const central = new Uint8Array(46);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(14, 0x21, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, contents.length, true);
    centralView.setUint32(24, contents.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, localOffset, true);
    centralRecords.push(central, name);
    localOffset += local.length + name.length + contents.length;
    centralSize += central.length + name.length;
  }
  if (entries.length > 0xffff || localOffset + centralSize > 0xffffffff) {
    throw new Error("Workbook archive is too large");
  }
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);
  return joinBytes([...localRecords, ...centralRecords, end]);
}

/** Create an XLSX workbook; untrusted values are inline strings and high precision stays text. */
export function reportWorkbookXlsx(
  title: string,
  headers: string[],
  rows: string[][],
  numericColumns: number[],
  direction: ExportDirection,
) {
  const sheet = worksheetXml(title, headers, rows, new Set(numericColumns), direction);
  return zipStored([
    {
      name: "[Content_Types].xml",
      contents:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    },
    {
      name: "_rels/.rels",
      contents:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    },
    {
      name: "xl/workbook.xml",
      contents:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>',
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      contents:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    },
    { name: "xl/worksheets/sheet1.xml", contents: sheet },
  ]);
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Build a standalone, data-escaped document usable by Word and browser printing. */
export function reportDocumentHtml(
  title: string,
  headers: string[],
  rows: string[][],
  direction: ExportDirection,
) {
  if (rows.some((row) => row.length !== headers.length)) {
    throw new Error("Report rows must match the header count");
  }
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
  const body = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
    .join("");
  return `<!doctype html><html lang="${direction === "rtl" ? "ar" : "en"}" dir="${direction}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#17212b}h1{font-size:20px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #9aa4ad;padding:6px;text-align:start;vertical-align:top}th{background:#edf1f4}tr{break-inside:avoid}@media print{body{margin:12mm}}</style></head><body><h1>${escapeHtml(title)}</h1><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
}
