import { useEffect, useMemo, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { displayDecimal } from "@/lib/bmk/decimalText";
import {
  openItemTotals,
  openItemsCsv,
  openItemsTable,
  openItemsWorkspaceSchema,
  type OpenItemsWorkspaceData,
} from "@/lib/bmk/openItems";
import { callRpc, RpcError, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import { t, type Key, type Lang } from "@/lib/i18n";
import { reportWorkbookXlsx } from "@/lib/bmk/reportExport";

type PartnerKind = "customer" | "supplier" | null;
type LoadState =
  | { key: string; status: "loading" }
  | { key: string; status: "ready"; data: OpenItemsWorkspaceData }
  | { key: string; status: "error"; denied: boolean };
const emptyAccounts: OpenItemsWorkspaceData["oi_accounts"] = [];

export function OpenItemsWorkspace({
  scope,
  token,
  arabic,
  partnerKind,
}: {
  scope: Scope;
  token: string;
  arabic: boolean;
  partnerKind: PartnerKind;
}) {
  const lang: Lang = arabic ? "ar" : "en";
  const label = (key: Key) => t(key, lang);
  const [accountId, setAccountId] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [search, setSearch] = useState("");
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<LoadState>({ key: "", status: "loading" });
  const { tenant_id, company_id, branch_id } = scope;
  const requestKey = JSON.stringify([
    tenant_id,
    company_id,
    branch_id,
    token,
    accountId,
    onlyOpen,
    retry,
  ]);
  const activeRequestKey = useRef(requestKey);
  activeRequestKey.current = requestKey;

  useEffect(() => {
    const controller = new AbortController();
    const key = requestKey;
    setState({ key, status: "loading" });
    const args = scopedArgs(
      "bmk_open_items_workspace",
      { tenant_id, company_id, branch_id },
      {
        p_account_id: accountId || null,
        p_only_open: onlyOpen,
      },
    );
    void callRpc("bmk_open_items_workspace", args, token, controller.signal)
      .then((raw) => {
        if (!controller.signal.aborted && activeRequestKey.current === key) {
          setState({ key, status: "ready", data: openItemsWorkspaceSchema.parse(raw) });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && activeRequestKey.current === key) {
          setState({ key, status: "error", denied: error instanceof RpcError && error.denied });
        }
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token, accountId, onlyOpen, retry, requestKey]);

  const status = state.key === requestKey ? state.status : "loading";
  const denied = state.key === requestKey && state.status === "error" && state.denied;
  const data = state.key === requestKey && state.status === "ready" ? state.data : null;
  const accounts = data?.oi_accounts ?? emptyAccounts;
  const rows = useMemo(() => {
    if (!data) return [];
    const normalizedSearch = search.trim().toLocaleLowerCase(lang);
    return data.items
      .filter(
        (item) => partnerKind === null || item.partner_type?.toLocaleLowerCase() === partnerKind,
      )
      .filter(
        (item) =>
          !normalizedSearch ||
          (item.document_no ?? "").toLocaleLowerCase(lang).includes(normalizedSearch),
      );
  }, [data, partnerKind, search, lang]);
  const totals = useMemo(() => openItemTotals(rows), [rows]);

  function downloadCsv() {
    if (!data || rows.length === 0) return;
    const csv = openItemsCsv(rows, data.oi_accounts, lang);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `open-items-${scope.company_id}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function downloadWorkbook() {
    if (!data || rows.length === 0) return;
    const {
      headers,
      rows: exportRows,
      numericColumns,
    } = openItemsTable(rows, data.oi_accounts, lang);
    const bytes = reportWorkbookXlsx(
      label("openItemsTitle"),
      headers,
      exportRows,
      numericColumns,
      arabic ? "rtl" : "ltr",
    );
    const url = URL.createObjectURL(
      new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `open-items-${scope.company_id}.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="grid gap-4" aria-labelledby="open-items-title">
      <h3 id="open-items-title" className="text-lg font-semibold">
        {label("openItemsTitle")}
      </h3>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
        <label className="grid min-w-52 flex-1 gap-1 text-sm">
          <span>{label("openItemsAccountFilter")}</span>
          <select
            className="h-10 rounded-md border bg-background px-3"
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
          >
            <option value="">{label("openItemsAllAccounts")}</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.code} · {account.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-52 flex-1 gap-1 text-sm">
          <span>{label("openItemsSearch")}</span>
          <Input value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={onlyOpen}
            onChange={(event) => setOnlyOpen(event.target.checked)}
          />
          {label("openItemsOnlyOpen")}
        </label>
        <Button type="button" variant="outline" disabled={rows.length === 0} onClick={downloadCsv}>
          <Download className="me-2 size-4" aria-hidden="true" />
          {label("openItemsExport")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={rows.length === 0}
          onClick={downloadWorkbook}
        >
          <Download className="me-2 size-4" aria-hidden="true" />
          {label("openItemsExportXlsx")}
        </Button>
      </div>

      <div aria-live="polite" aria-busy={status === "loading"}>
        {status === "loading" ? (
          <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            {label("openItemsLoading")}
          </p>
        ) : status === "error" ? (
          <div role="alert" className="grid gap-3 rounded-xl border bg-card p-4 text-sm">
            <p>{label(denied ? "openItemsDenied" : "openItemsLoadError")}</p>
            <Button
              className="w-fit"
              type="button"
              variant="outline"
              onClick={() => setRetry((value) => value + 1)}
            >
              {label("openItemsTryAgain")}
            </Button>
          </div>
        ) : (
          <div className="grid gap-4">
            {totals.length > 0 && (
              <div
                className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
                aria-label={label("openItemsTotal")}
              >
                {totals.map((total) => (
                  <div key={total.currency} className="rounded-xl border bg-card p-3">
                    <p className="text-xs text-muted-foreground">{label("openItemsTotal")}</p>
                    <p className="font-mono text-sm tabular-nums" dir="ltr">
                      {total.currency} {displayDecimal(total.amount)}
                    </p>
                  </div>
                ))}
              </div>
            )}
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full min-w-[42rem] text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    {[
                      "openItemsEntryDate",
                      "openItemsDocument",
                      "openItemsPartnerType",
                      "openItemsCurrency",
                      "openItemsAmount",
                      "openItemsStatus",
                    ].map((key) => (
                      <th
                        key={key}
                        scope="col"
                        className="px-3 py-2 text-start font-medium whitespace-nowrap"
                      >
                        {label(key as Key)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((item) => (
                    <tr key={item.id} className="border-t">
                      <td className="px-3 py-2 whitespace-nowrap">
                        <bdi dir="ltr">{item.entry_date}</bdi>
                      </td>
                      <td className="px-3 py-2">
                        <bdi dir="ltr">{item.document_no || "—"}</bdi>
                      </td>
                      <td className="px-3 py-2">
                        {label(
                          item.partner_type === "customer"
                            ? "openItemsCustomer"
                            : item.partner_type === "supplier"
                              ? "openItemsSupplier"
                              : "openItemsOther",
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <bdi dir="ltr">{item.currency || "—"}</bdi>
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums" dir="ltr">
                        {displayDecimal(item.amount)}
                      </td>
                      <td className="px-3 py-2">
                        {label(item.open ? "openItemsOpen" : "openItemsCleared")}
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td className="px-3 py-6 text-center text-muted-foreground" colSpan={6}>
                        {label("openItemsNoRows")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
