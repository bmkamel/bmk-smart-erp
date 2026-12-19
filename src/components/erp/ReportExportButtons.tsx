import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportCsv } from "@/lib/bmk/financialWorkspace";
import { reportDocumentHtml, reportWorkbookXlsx } from "@/lib/bmk/reportExport";

export type ReportTable = { headers: string[]; rows: string[][]; numericColumns: number[] };

type Props = {
  /** Null or empty-rows table disables every button. */
  table: ReportTable | null;
  title: string;
  fileBase: string;
  arabic: boolean;
  csvLabel: string;
  xlsxLabel: string;
  printLabel: string;
};

/** Shared CSV / XLSX / print export buttons following the reportExport pattern. */
export function ReportExportButtons({
  table,
  title,
  fileBase,
  arabic,
  csvLabel,
  xlsxLabel,
  printLabel,
}: Props) {
  const disabled = !table || table.rows.length === 0;

  function download(blob: Blob, extension: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${fileBase}.${extension}`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() =>
          table &&
          download(
            new Blob([reportCsv(table.headers, table.rows, table.numericColumns)], {
              type: "text/csv;charset=utf-8",
            }),
            "csv",
          )
        }
      >
        <Download className="me-2 size-4" aria-hidden="true" />
        {csvLabel}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() =>
          table &&
          download(
            new Blob(
              [
                reportWorkbookXlsx(
                  title,
                  table.headers,
                  table.rows,
                  table.numericColumns,
                  arabic ? "rtl" : "ltr",
                ),
              ],
              {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              },
            ),
            "xlsx",
          )
        }
      >
        <Download className="me-2 size-4" aria-hidden="true" />
        {xlsxLabel}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          if (!table) return;
          const printWindow = window.open("", "_blank");
          if (!printWindow) return;
          printWindow.onload = () => printWindow.print();
          printWindow.document.open();
          printWindow.document.write(
            reportDocumentHtml(title, table.headers, table.rows, arabic ? "rtl" : "ltr"),
          );
          printWindow.document.close();
        }}
      >
        {printLabel}
      </Button>
    </div>
  );
}
