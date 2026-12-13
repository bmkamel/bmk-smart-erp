import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { inspectUecoaJson, UECOA_COLUMNS } from "@/lib/bmk/uecoaJson";

export function UecoaPreview({
  arabic,
  existingCodes,
  busy,
}: {
  arabic: boolean;
  existingCodes: readonly string[];
  busy: boolean;
}) {
  const [source, setSource] = useState("");
  const [fileError, setFileError] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const request = useRef(0);
  const label = (en: string, ar: string) => (arabic ? ar : en);
  const result = source ? inspectUecoaJson(source, existingCodes) : null;
  const rows = result?.rows ?? [];
  const q = query.trim().toLowerCase();
  const filtered = rows.filter((r) =>
    [r.code, r.name_ar, r.name_en].some((v) => v.toLowerCase().includes(q)),
  );
  const current = Math.min(page, Math.max(0, Math.ceil(filtered.length / 25) - 1));
  async function read(file?: File) {
    const id = ++request.current;
    setSource("");
    setFileError(false);
    setPage(0);
    if (!file) return;
    try {
      if (file.size > 16_000_000) throw new Error("file_limit");
      const value = await file.text();
      if (request.current === id) setSource(value || " ");
    } catch {
      if (request.current === id) setFileError(true);
    }
  }
  return (
    <section className="grid gap-3 rounded-lg border p-3" dir={arabic ? "rtl" : "ltr"}>
      <h5 className="font-semibold">
        {label("Enterprise chart preview (UECOA)", "معاينة دليل الحسابات المؤسسي (UECOA)")}
      </h5>
      <p className="text-sm text-muted-foreground">
        {label(
          "Read-only preview. No accounts will be saved. Server import is not yet available.",
          "معاينة للقراءة فقط. لن تحفظ أي حسابات. الاستيراد عبر الخادم غير متاح بعد.",
        )}
      </p>
      <label className="grid gap-1 text-sm">
        {label("Select UECOA JSON file", "اختر ملف UECOA بصيغة JSON")}
        <Input
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={(e) => void read(e.currentTarget.files?.[0])}
        />
      </label>
      {fileError && (
        <p role="alert">
          {label(
            "Cannot read file or file exceeds size limit.",
            "تعذرت قراءة الملف أو تجاوز الحد المسموح.",
          )}
        </p>
      )}
      {result && result.errors.length > 0 && (
        <div role="alert" className="grid gap-1">
          <p>
            {label("Validation failed", "فشل التحقق")}: {result.errors.length}
          </p>
          <ul className="max-h-48 overflow-auto text-xs" dir="ltr">
            {result.errors.slice(0, 100).map((error, i) => (
              <li key={i}>{error}</li>
            ))}
          </ul>
        </div>
      )}
      {result && !result.errors.length && (
        <>
          <p role="status">
            {label("Validated accounts", "الحسابات التي اجتازت التحقق")}: {rows.length} {"· "}
            {label("Postable candidates", "مرشحة للترحيل")}:{" "}
            {rows.filter((r) => r.is_postable).length}
          </p>
          <p className="text-sm text-muted-foreground">
            {label(
              "Reference preview only. Group publication and company mapping require server approval.",
              "معاينة مرجعية فقط. نشر دليل المجموعة وربط الشركات يتطلب اعتماد الخادم.",
            )}
          </p>
          <label className="grid gap-1 text-sm">
            {label("Search account names or code", "البحث بالاسم أو الكود")}
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {UECOA_COLUMNS.map((k) => (
                    <th key={k} className="p-2 text-start" scope="col">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.slice(current * 25, current * 25 + 25).map((r) => (
                  <tr key={r.code} className="border-t">
                    {UECOA_COLUMNS.map((k) => (
                      <td key={k} className="p-2">
                        <bdi>{String(r[k])}</bdi>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button
              type="button"
              className="rounded border px-3 py-1 disabled:opacity-50"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              {label("Previous", "السابق")}
            </button>
            <span>
              {current + 1} / {Math.max(1, Math.ceil(filtered.length / 25))}
            </span>
            <button
              type="button"
              className="rounded border px-3 py-1 disabled:opacity-50"
              disabled={(current + 1) * 25 >= filtered.length}
              onClick={() => setPage(current + 1)}
            >
              {label("Next", "التالي")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
