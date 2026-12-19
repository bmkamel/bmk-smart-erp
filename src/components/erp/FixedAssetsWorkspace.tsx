import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { displayDecimal } from "@/lib/bmk/decimalText";
import { fixedAssetSaveArgs, isAssetCategoryPostable } from "@/lib/bmk/fixedAssets";
import { fixedAssetsRegisterTable } from "@/lib/bmk/financeReports";
import { ReportExportButtons } from "./ReportExportButtons";
import { callRpc, RpcError, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import { t, type Key, type Lang } from "@/lib/i18n";

const assetsSchema = z.object({
  categories: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      method: z.string(),
      useful_life_months: z.number(),
      asset_account_id: z.uuid().nullable(),
      accum_depr_account_id: z.uuid().nullable(),
      depr_expense_account_id: z.uuid().nullable(),
    }),
  ),
  assets: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      display_code: z.string().nullable(),
      name: z.string(),
      category_id: z.uuid(),
      acquisition_date: z.string(),
      cost: z.string(),
      accumulated_depreciation: z.string(),
      nbv: z.string(),
      status: z.enum(["ACTIVE", "FULLY_DEPRECIATED", "DISPOSED"]),
    }),
  ),
});
const chartSchema = z.object({
  accounts: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      active: z.boolean(),
      category: z.string(),
      normal_side: z.string(),
      postable: z.boolean(),
    }),
  ),
});
type Data = z.infer<typeof assetsSchema>;
type Account = z.infer<typeof chartSchema>["accounts"][number];
const EMPTY_ACCOUNTS: Account[] = [];
type Props = { scope: Scope; token: string; arabic: boolean };
type Notice = { ok: boolean; text: string };
const emptyAsset = {
  categoryId: "",
  code: "",
  nameEn: "",
  nameAr: "",
  acquisitionDate: new Date().toISOString().slice(0, 10),
  cost: "",
  salvageValue: "0",
  usefulLifeMonths: "60",
};

export function FixedAssetsWorkspace({ scope, token, arabic }: Props) {
  const lang: Lang = arabic ? "ar" : "en";
  const label = (key: Key) => t(key, lang);
  const [data, setData] = useState<Data | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [revision, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [draft, setDraft] = useState(emptyAsset);
  const [search, setSearch] = useState("");
  const { tenant_id, company_id, branch_id } = scope;
  const requestKey = JSON.stringify([tenant_id, company_id, branch_id, token]);
  const activeRequestKey = useRef(requestKey);
  activeRequestKey.current = requestKey;
  const currentData = loadedKey === requestKey ? data : null;
  const currentAccounts = loadedKey === requestKey ? accounts : EMPTY_ACCOUNTS;
  const validCategories = useMemo(
    () =>
      currentData?.categories.filter((category) =>
        isAssetCategoryPostable(category, currentAccounts),
      ) ?? [],
    [currentData, currentAccounts],
  );
  const filteredAssets = useMemo(() => {
    const query = search.trim().toLocaleLowerCase(lang);
    if (!query) return currentData?.assets ?? [];
    return (currentData?.assets ?? []).filter((asset) =>
      `${asset.code} ${asset.display_code ?? ""} ${asset.name}`
        .toLocaleLowerCase(lang)
        .includes(query),
    );
  }, [currentData, lang, search]);

  useEffect(() => {
    setNotice(null);
    setSearch("");
    setDraft(emptyAsset);
  }, [requestKey]);

  useEffect(() => {
    const controller = new AbortController();
    const scopeKey = requestKey;
    setData(null);
    setAccounts([]);
    setLoadedKey("");
    setError(null);
    setLoading(true);
    const requestScope = { tenant_id, company_id, branch_id };
    void Promise.all([
      callRpc<unknown>(
        "bmk_assets_workspace",
        scopedArgs("bmk_assets_workspace", requestScope),
        token,
        controller.signal,
      ),
      callRpc<unknown>(
        "bmk_chart_workspace",
        scopedArgs("bmk_chart_workspace", requestScope),
        token,
        controller.signal,
      ),
    ])
      .then(([rawAssets, rawChart]) => {
        const parsedAssets = assetsSchema.parse(rawAssets);
        const parsedChart = chartSchema.parse(rawChart);
        if (controller.signal.aborted || activeRequestKey.current !== scopeKey) return;
        setData(parsedAssets);
        setAccounts(parsedChart.accounts);
        setDraft((current) => ({
          ...current,
          categoryId: parsedAssets.categories.some((category) => category.id === current.categoryId)
            ? current.categoryId
            : "",
        }));
        setLoadedKey(scopeKey);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted || activeRequestKey.current !== scopeKey) return;
        setError(cause instanceof RpcError && cause.denied ? "denied" : "load");
      })
      .finally(() => {
        if (!controller.signal.aborted && activeRequestKey.current === scopeKey) setLoading(false);
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token, revision, requestKey]);

  async function saveAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentData || busy) return;
    setBusy(true);
    setNotice(null);
    let args: ReturnType<typeof fixedAssetSaveArgs>;
    try {
      args = fixedAssetSaveArgs(draft, validCategories);
    } catch {
      setNotice({ ok: false, text: label("assetsValidationError") });
      setBusy(false);
      return;
    }
    try {
      await callRpc("bmk_save_asset", scopedArgs("bmk_save_asset", scope, args), token);
      setNotice({ ok: true, text: label("assetsSaved") });
      setDraft(emptyAsset);
      refresh((value) => value + 1);
    } catch {
      setNotice({ ok: false, text: label("assetsActionFailed") });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !currentData) return <p role="status">{label("assetsLoading")}</p>;
  if (error && !currentData)
    return (
      <section className="grid gap-3" role="alert">
        <p>{label(error === "denied" ? "assetsDenied" : "assetsLoadError")}</p>
        <Button className="w-fit" variant="outline" onClick={() => refresh((value) => value + 1)}>
          {label("assetsRetry")}
        </Button>
      </section>
    );
  if (!currentData) return null;

  return (
    <section className="grid gap-5" aria-labelledby="fixed-assets-title" aria-busy={busy}>
      <header className="grid gap-2">
        <h2 id="fixed-assets-title" className="text-xl font-semibold">
          {label("assetsWorkspaceTitle")}
        </h2>
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          {label("assetsRegisterCaveat")}
        </p>
        <p className="text-sm text-muted-foreground">{label("assetsLifecycleGate")}</p>
      </header>
      {notice && (
        <p role={notice.ok ? "status" : "alert"} className="rounded-md border p-3 text-sm">
          {notice.text}
        </p>
      )}
      {error && (
        <p role="alert">{label(error === "denied" ? "assetsDenied" : "assetsLoadError")}</p>
      )}

      <section
        className="grid gap-3 rounded-xl border bg-card p-4"
        aria-labelledby="asset-register-title"
      >
        <h3 id="asset-register-title" className="font-semibold">
          {label("assetsRegisterTitle")}
        </h3>
        {validCategories.length === 0 ? (
          <p className="text-sm text-muted-foreground">{label("assetsNoConfiguredCategory")}</p>
        ) : (
          <form className="grid gap-3" onSubmit={(event) => void saveAsset(event)}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <label className="grid gap-1 text-sm">
                <span>{label("assetsCategory")}</span>
                <select
                  className="h-10 rounded-md border bg-background px-3"
                  value={draft.categoryId}
                  required
                  onChange={(event) => setDraft({ ...draft, categoryId: event.target.value })}
                >
                  <option value="">{label("assetsSelectCategory")}</option>
                  {validCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.code} · {category.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                <span>{label("assetsCode")}</span>
                <Input
                  value={draft.code}
                  required
                  maxLength={100}
                  onChange={(event) => setDraft({ ...draft, code: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span>{label("assetsNameEn")}</span>
                <Input
                  value={draft.nameEn}
                  onChange={(event) => setDraft({ ...draft, nameEn: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span>{label("assetsNameAr")}</span>
                <Input
                  value={draft.nameAr}
                  dir="rtl"
                  onChange={(event) => setDraft({ ...draft, nameAr: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span>{label("assetsAcquisitionDate")}</span>
                <Input
                  type="date"
                  value={draft.acquisitionDate}
                  required
                  onChange={(event) => setDraft({ ...draft, acquisitionDate: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span>{label("assetsCost")}</span>
                <Input
                  inputMode="decimal"
                  value={draft.cost}
                  required
                  onChange={(event) => setDraft({ ...draft, cost: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span>{label("assetsSalvageValue")}</span>
                <Input
                  inputMode="decimal"
                  value={draft.salvageValue}
                  required
                  onChange={(event) => setDraft({ ...draft, salvageValue: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span>{label("assetsLifeMonths")}</span>
                <Input
                  type="number"
                  min="1"
                  max="2147483647"
                  step="1"
                  value={draft.usefulLifeMonths}
                  required
                  onChange={(event) => setDraft({ ...draft, usefulLifeMonths: event.target.value })}
                />
              </label>
            </div>
            <Button className="w-fit" type="submit" disabled={busy}>
              {label("assetsRegisterAsset")}
            </Button>
          </form>
        )}
      </section>

      <section className="grid gap-3" aria-labelledby="asset-register-list-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="asset-register-list-title" className="font-semibold">
            {label("assetsRegisterList")}
          </h3>
          <ReportExportButtons
            table={fixedAssetsRegisterTable(filteredAssets, currentData.categories, lang)}
            title={label("assetsRegisterList")}
            fileBase={`fixed-assets-register-${scope.company_id}`}
            arabic={arabic}
            csvLabel={label("assetsExportCsv")}
            xlsxLabel={label("assetsExportXlsx")}
            printLabel={label("assetsPrint")}
          />
          <Input
            className="max-w-sm"
            aria-label={label("assetsSearch")}
            placeholder={label("assetsSearch")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/50">
              <tr>
                {(
                  [
                    "assetsCode",
                    "assetsName",
                    "assetsCategory",
                    "assetsAcquisitionDate",
                    "assetsCost",
                    "assetsAccumulated",
                    "assetsNbv",
                    "assetsStatus",
                  ] as const
                ).map((key) => (
                  <th key={key} scope="col" className="px-3 py-2 text-start font-medium">
                    {label(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredAssets.map((asset) => (
                <tr key={asset.id} className="border-t">
                  <td className="px-3 py-2">
                    <bdi dir="ltr">{asset.display_code ?? asset.code}</bdi>
                  </td>
                  <td className="px-3 py-2">{asset.name}</td>
                  <td className="px-3 py-2">
                    {currentData.categories.find((category) => category.id === asset.category_id)
                      ?.name ?? "—"}
                  </td>
                  <td className="px-3 py-2">
                    <bdi dir="ltr">{asset.acquisition_date}</bdi>
                  </td>
                  {[asset.cost, asset.accumulated_depreciation, asset.nbv].map((amount, index) => (
                    <td key={index} className="px-3 py-2 text-end font-mono tabular-nums" dir="ltr">
                      {displayDecimal(amount)}
                    </td>
                  ))}
                  <td className="px-3 py-2">
                    {label(
                      asset.status === "ACTIVE"
                        ? "assetsActive"
                        : asset.status === "DISPOSED"
                          ? "assetsDisposed"
                          : "assetsFullyDepreciated",
                    )}
                  </td>
                </tr>
              ))}
              {filteredAssets.length === 0 && (
                <tr>
                  <td className="px-3 py-4 text-muted-foreground" colSpan={8}>
                    {label("assetsNoRecords")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
