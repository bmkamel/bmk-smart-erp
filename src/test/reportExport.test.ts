import { describe, expect, it } from "vitest";
import { reportWorkbookXlsx } from "@/lib/bmk/reportExport";

function localEntries(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map<string, string>();
  let offset = 0;
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const contentStart = nameStart + nameLength + extraLength;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    entries.set(name, decoder.decode(bytes.subarray(contentStart, contentStart + compressedSize)));
    offset = contentStart + compressedSize;
  }
  return { entries, offset };
}

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function expectValidCentralDirectory(bytes: Uint8Array, localEnd: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = localEnd;
  let count = 0;
  while (view.getUint32(offset, true) === 0x02014b50) {
    const expectedCrc = view.getUint32(offset + 16, true);
    const size = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const contentOffset = localOffset + 30 + localNameLength + localExtraLength;
    expect(crc32(bytes.subarray(contentOffset, contentOffset + size))).toBe(expectedCrc);
    offset += 46 + nameLength + extraLength + commentLength;
    count += 1;
  }
  expect(view.getUint32(offset, true)).toBe(0x06054b50);
  expect(view.getUint16(offset + 8, true)).toBe(count);
  expect(view.getUint16(offset + 10, true)).toBe(count);
}

describe("native Excel report exports", () => {
  it("builds a valid stored ZIP workbook with safe text, exact decimals, RTL and all rows", () => {
    const bytes = reportWorkbookXlsx(
      "تقرير <مالي>",
      ["البند", "المبلغ"],
      [
        ["=HYPERLINK(1)", "12.50"],
        ["رصيد دقيق", "9007199254740993.1234"],
      ],
      [1],
      "rtl",
    );
    const signature = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
      0,
      true,
    );
    expect(signature).toBe(0x04034b50);
    const { entries, offset } = localEntries(bytes);
    expectValidCentralDirectory(bytes, offset);
    expect([...entries.keys()]).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/worksheets/sheet1.xml",
    ]);
    expect(
      new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true),
    ).toBe(0x02014b50);
    const sheet = entries.get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain('rightToLeft="1"');
    expect(sheet).toContain("&lt;مالي&gt;");
    expect(sheet).toContain("=HYPERLINK(1)");
    expect(sheet).toContain('<c r="B3"><v>12.50</v></c>');
    expect(sheet).toContain(
      '<c r="B4" t="inlineStr"><is><t xml:space="preserve">9007199254740993.1234</t></is></c>',
    );
  });

  it("rejects malformed rows and columns beyond Excel worksheet limits", () => {
    expect(() => reportWorkbookXlsx("Report", ["A", "B"], [["one"]], [], "ltr")).toThrow(
      "Report rows must match the header count",
    );
    expect(() => reportWorkbookXlsx("Report", [], [], [], "ltr")).toThrow(
      "Report exceeds Excel worksheet limits",
    );
    expect(() => reportWorkbookXlsx("Report", ["A"], [["x".repeat(32_768)]], [], "ltr")).toThrow(
      "Report cell exceeds Excel text limits",
    );
  });
});
