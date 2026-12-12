export type ExportDirection = "ltr" | "rtl";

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
