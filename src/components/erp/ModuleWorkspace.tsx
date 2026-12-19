import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RPC_SIGNATURES, type RpcName } from "@/lib/bmk/contract";
import { rpcTitle, type Area } from "@/lib/bmk/areas";
import {
  companyModuleSelection,
  type ModuleCatalog,
  type CompanyEntitlements,
} from "@/lib/bmk/moduleActivation";
import { callRpc, coerceArg, RpcError, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import { genericActionPlan } from "@/lib/bmk/genericFinanceControl";
import { isLegacyAutomaticPostingRpc } from "@/lib/bmk/legacyPostingPolicy";
import { OpenItemsWorkspace } from "@/components/erp/OpenItemsWorkspace";
import { ProcurementWorkspace } from "@/components/erp/ProcurementWorkspace";
import { SalesWorkspace } from "@/components/erp/SalesWorkspace";
import { InventoryWorkspace } from "@/components/erp/InventoryWorkspace";
import { InventoryTransferWorkspace } from "@/components/erp/InventoryTransferWorkspace";
import { FxRevaluationWorkspace } from "@/components/erp/FxRevaluationWorkspace";
import { PeriodCloseWorkspace } from "@/components/erp/PeriodCloseWorkspace";
import { RecurringJournalWorkspace } from "@/components/erp/RecurringJournalWorkspace";
import { FixedAssetsWorkspace } from "@/components/erp/FixedAssetsWorkspace";
import { ChartOfAccountsWorkspace } from "@/components/erp/ChartOfAccountsWorkspace";
import { LeasePostingWorkspace } from "@/components/erp/LeasePostingWorkspace";
import { GovernedPostingWorkspace } from "@/components/erp/GovernedPostingWorkspace";
import { BankReconciliationWorkspace } from "@/components/erp/BankReconciliationWorkspace";
import { FinancialEnginesWorkspace } from "@/components/erp/FinancialEnginesWorkspace";
import { InventoryCostingWorkspace } from "@/components/erp/InventoryCostingWorkspace";
import { PricingWorkspace } from "@/components/erp/PricingWorkspace";
import { ReturnsWorkspace } from "@/components/erp/ReturnsWorkspace";
import { EndOfServiceWorkspace } from "@/components/erp/EndOfServiceWorkspace";
import { IncomeTaxWorkspace } from "@/components/erp/IncomeTaxWorkspace";
import { BillingWorkspace } from "@/components/erp/BillingWorkspace";
import { PayrollWorkspace } from "@/components/erp/PayrollWorkspace";
import { ConsolidationWorkspace } from "@/components/erp/ConsolidationWorkspace";
import { ParallelLedgersWorkspace } from "@/components/erp/ParallelLedgersWorkspace";
import { CalculationPersistencePanel } from "@/components/erp/CalculationPersistencePanel";
import { ReportExportButtons } from "@/components/erp/ReportExportButtons";
import { budgetTaxViewTable } from "@/lib/bmk/budgetTaxReports";
import type { CalculationSuite } from "@/lib/bmk/calculationPersistence";

type L = (en: string, ar: string) => string;
const yearCloseMigrationVerified = import.meta.env["VITE_BMK_YEAR_CLOSE_0051_APPLIED"] === "true";
const commercialQuantityMigrationVerified =
  import.meta.env["VITE_BMK_COMMERCIAL_QUANTITY_GUARDS_0054_APPLIED"] === "true";
const fxRevaluationMigrationVerified =
  import.meta.env["VITE_BMK_FX_REVALUATION_0048_APPLIED"] === "true";
const periodCloseMigrationVerified =
  import.meta.env["VITE_BMK_PERIOD_CLOSE_0049_APPLIED"] === "true";
const recurringTemplateMigrationVerified =
  import.meta.env["VITE_BMK_RECURRING_TEMPLATE_0034_APPLIED"] === "true";
const governedPostingMigrationVerified =
  import.meta.env["VITE_BMK_GOVERNED_POSTING_0072_APPLIED"] === "true";
const bankReconciliationMigrationVerified =
  import.meta.env["VITE_BMK_BANK_RECONCILIATION_0074_APPLIED"] === "true";
const leasePostingMigrationVerified =
  import.meta.env["VITE_BMK_LEASE_POSTING_0056_APPLIED"] === "true";
const inventoryTransfersMigrationVerified =
  import.meta.env["VITE_BMK_INVENTORY_TRANSFERS_0062_APPLIED"] === "true";
const SCOPE_ARGS = new Set(["t", "c", "b", "p_tenant_id"]);
const userArgs = (name: RpcName) => RPC_SIGNATURES[name].filter(([a]) => !SCOPE_ARGS.has(a));
const argLabel = (a: string) => a.replace(/^p_/, "").replace(/_/g, " ");

function describeError(e: unknown, label: L) {
  if (e instanceof RpcError && e.denied)
    return label(
      "You do not have permission for this action in the selected company.",
      "ليست لديك صلاحية لهذا الإجراء في الشركة المحددة.",
    );
  if (e instanceof SyntaxError)
    return label("A JSON field is not valid.", "أحد حقول JSON غير صالح.");
  return e instanceof Error ? e.message : label("Request failed.", "تعذّر تنفيذ الطلب.");
}

/** Collects {id, label} pairs from any payload so uuid inputs can offer real records. */
function collectRefs(data: unknown, arabic: boolean, out = new Map<string, string>()) {
  if (Array.isArray(data)) data.forEach((d) => collectRefs(d, arabic, out));
  else if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    const id = o["id"];
    if (typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)) {
      const name = (arabic ? o["name_ar"] : o["name_en"]) ?? o["name"] ?? o["description"];
      const code = o["code"] ?? o["number"] ?? o["po_number"] ?? o["so_number"] ?? o["student_no"];
      out.set(id, [code, name].filter((x) => typeof x === "string" && x).join(" — ") || id);
    }
    Object.values(o).forEach((v) => collectRefs(v, arabic, out));
  }
  return out;
}

function Cell({ v }: { v: unknown }) {
  if (v === null || v === undefined || v === "")
    return <span className="text-muted-foreground">—</span>;
  if (typeof v === "boolean") return <span>{v ? "✓" : "✗"}</span>;
  if (typeof v === "object")
    return (
      <span className="text-muted-foreground">{Array.isArray(v) ? `[${v.length}]` : "{…}"}</span>
    );
  const s = String(v);
  return /^[0-9a-f-]{36}$/i.test(s) ? (
    <bdi dir="ltr" className="font-mono text-xs">
      {s.slice(0, 8)}
    </bdi>
  ) : (
    <bdi>{s}</bdi>
  );
}

/** Renders whatever the RPC returns: arrays of records as tables, scalars as a summary. */
function Payload({
  data,
  arabic,
  label,
  depth = 0,
}: {
  data: unknown;
  arabic: boolean;
  label: L;
  depth?: number;
}) {
  if (Array.isArray(data)) {
    if (data.length === 0)
      return (
        <p className="text-sm text-muted-foreground">
          {label("No records yet.", "لا توجد سجلات بعد.")}
        </p>
      );
    if (typeof data[0] !== "object" || data[0] === null)
      return <p className="text-sm">{data.map(String).join(", ")}</p>;
    const hide = arabic ? "name_en" : "name_ar";
    const cols = Object.keys(data[0] as object)
      .filter((k) => k !== hide && k !== "id")
      .slice(0, 9);
    return (
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              {cols.map((c) => (
                <th
                  key={c}
                  scope="col"
                  className="px-3 py-2 text-start font-medium whitespace-nowrap"
                >
                  {argLabel(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.slice(0, 200).map((row, i) => (
              <tr key={i} className="border-t">
                {cols.map((c) => (
                  <td key={c} className="px-3 py-2 align-top whitespace-nowrap">
                    <Cell v={(row as Record<string, unknown>)[c]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (data && typeof data === "object") {
    const entries = Object.entries(data as Record<string, unknown>);
    const scalars = entries.filter(([, v]) => v === null || typeof v !== "object");
    const nested = entries.filter(([, v]) => v !== null && typeof v === "object");
    return (
      <div className="grid gap-4">
        {scalars.length > 0 && (
          <dl className="grid gap-2 sm:grid-cols-3">
            {scalars.map(([k, v]) => (
              <div key={k} className="min-w-0 rounded-md border p-2">
                <dt className="text-xs text-muted-foreground">{argLabel(k)}</dt>
                <dd className="truncate font-medium">
                  <Cell v={v} />
                </dd>
              </div>
            ))}
          </dl>
        )}
        {nested.map(([k, v]) => (
          <section key={k} className="grid gap-2">
            <h4 className={depth === 0 ? "font-semibold" : "text-sm font-medium"}>{argLabel(k)}</h4>
            <Payload data={v} arabic={arabic} label={label} depth={depth + 1} />
          </section>
        ))}
      </div>
    );
  }
  return (
    <p className="text-sm">
      <Cell v={data} />
    </p>
  );
}

function ArgFields({ name, refs, label }: { name: RpcName; refs: Map<string, string>; label: L }) {
  const listId = `refs-${name}`;
  return (
    <>
      <datalist id={listId}>
        {[...refs].map(([id, l]) => (
          <option key={id} value={id}>
            {l}
          </option>
        ))}
      </datalist>
      {userArgs(name).map(([a, type]) => (
        <label key={a} className="grid gap-1 text-sm">
          <span>
            {argLabel(a)}{" "}
            <span className="text-xs text-muted-foreground" dir="ltr">
              ({type})
            </span>
          </span>
          {type === "jsonb" ? (
            <textarea
              name={a}
              rows={3}
              dir="ltr"
              className="rounded-md border bg-background p-2 font-mono text-xs"
              placeholder='[{"…": "…"}]'
            />
          ) : type === "boolean" ? (
            <select name={a} className="rounded-md border bg-background p-2" defaultValue="">
              <option value="">—</option>
              <option value="true">{label("Yes", "نعم")}</option>
              <option value="false">{label("No", "لا")}</option>
            </select>
          ) : (
            <Input
              name={a}
              dir="ltr"
              type={
                type === "date"
                  ? "date"
                  : type.startsWith("time")
                    ? "time"
                    : type === "integer" || type === "bigint"
                      ? "number"
                      : "text"
              }
              inputMode={type === "numeric" ? "decimal" : undefined}
              list={type === "uuid" ? listId : undefined}
            />
          )}
        </label>
      ))}
    </>
  );
}

function readArgs(name: RpcName, form: HTMLFormElement) {
  const fd = new FormData(form);
  const out: Record<string, unknown> = {};
  for (const [a, type] of userArgs(name)) out[a] = coerceArg(type, String(fd.get(a) ?? ""));
  return out;
}

function CalculationSuiteShell({
  suite,
  scope,
  token,
  arabic,
  children,
}: {
  suite: CalculationSuite;
  scope: Scope;
  token: string;
  arabic: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-4">
      {children}
      <CalculationPersistencePanel suite={suite} scope={scope} token={token} arabic={arabic} />
    </div>
  );
}

export function ModuleWorkspace({
  area,
  scope,
  token,
  arabic,
  onNavigate,
}: {
  area: Area;
  scope: Scope;
  token: string;
  arabic: boolean;
  onNavigate: (id: string) => void;
}) {
  const label = useCallback<L>((en, ar) => (arabic ? ar : en), [arabic]);
  const [view, setView] = useState<RpcName | undefined>(area.views[0]);
  const [viewArgs, setViewArgs] = useState<Record<string, unknown>>({});
  const requestKey = JSON.stringify([
    area.id,
    view,
    scope.tenant_id,
    scope.company_id,
    scope.branch_id,
    token,
    viewArgs,
  ]);
  const activeRequestKey = useRef(requestKey);
  activeRequestKey.current = requestKey;
  const [state, setState] = useState<{
    status: "loading" | "ready" | "error";
    data?: unknown;
    error?: string;
    key: string;
  }>({ status: "loading", key: requestKey });
  const [action, setAction] = useState<RpcName | null>(null);
  const [actionMsg, setActionMsg] = useState<{
    ok: boolean;
    text: string;
    data?: unknown;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const {
    actions: genericActions,
    destinations: financeDestinations,
    blockedActions,
  } = genericActionPlan(area.actions, area.id, {
    yearCloseMigrationVerified,
    commercialQuantityMigrationVerified,
  });
  const isOpenItemsView = view === "bmk_open_items_workspace";
  const isSpecializedCommercialArea = ["procurement", "sales", "inventory"].includes(area.id);
  const isSpecializedFxArea = area.id === "fx" && fxRevaluationMigrationVerified;
  const isSpecializedPeriodCloseArea = area.id === "period-close";
  const isSpecializedRecurringArea = area.id === "recurring";
  const isSpecializedAssetsArea = area.id === "assets";
  const isSpecializedChartArea = area.id === "chart";
  const isSpecializedLeaseArea = area.id === "leases" && leasePostingMigrationVerified;
  const isSpecializedEnginesArea = area.id === "financial-engines";
  const isSpecializedCostingArea = area.id === "inventory-costing";
  const isSpecializedEosbArea = area.id === "end-of-service";
  const isSpecializedIncomeTaxArea = area.id === "income-tax";
  const isSpecializedBillingArea = area.id === "billing";
  const isSpecializedPayrollArea = area.id === "payroll";
  const isSpecializedConsolidationArea = area.id === "consolidation";
  const isSpecializedParallelLedgersArea = area.id === "parallel-ledgers";
  const isSpecializedReturnsArea = area.id === "returns";
  const isSpecializedPricingArea = area.id === "pricing";
  const needsInput = !isOpenItemsView && view !== undefined && userArgs(view).length > 0;
  const ready = !needsInput || Object.keys(viewArgs).length > 0;

  const load = useCallback(
    (signal?: AbortSignal) => {
      if (
        isSpecializedCommercialArea ||
        isSpecializedFxArea ||
        isSpecializedPeriodCloseArea ||
        isSpecializedRecurringArea ||
        isSpecializedAssetsArea ||
        isSpecializedChartArea ||
        isSpecializedLeaseArea ||
        isSpecializedEnginesArea ||
        isSpecializedCostingArea ||
        isSpecializedEosbArea ||
        isSpecializedIncomeTaxArea ||
        isSpecializedBillingArea ||
        isSpecializedPayrollArea ||
        isSpecializedConsolidationArea ||
        isSpecializedParallelLedgersArea ||
        isSpecializedReturnsArea ||
        isSpecializedPricingArea ||
        view === undefined ||
        isOpenItemsView ||
        !ready
      ) {
        setState({ status: "ready", key: requestKey });
        return;
      }
      const key = requestKey;
      setState({ status: "loading", key });
      callRpc(view, scopedArgs(view, scope, viewArgs), token, signal)
        .then((data) => {
          if (!signal?.aborted && activeRequestKey.current === key)
            setState({ status: "ready", data, key });
        })
        .catch((e: unknown) => {
          if (!signal?.aborted && activeRequestKey.current === key)
            setState({ status: "error", error: describeError(e, label), key });
        });
    },
    [
      view,
      viewArgs,
      scope,
      token,
      ready,
      label,
      isOpenItemsView,
      isSpecializedCommercialArea,
      isSpecializedFxArea,
      isSpecializedPeriodCloseArea,
      isSpecializedRecurringArea,
      isSpecializedAssetsArea,
      isSpecializedChartArea,
      isSpecializedLeaseArea,
      isSpecializedEnginesArea,
      isSpecializedCostingArea,
      isSpecializedEosbArea,
      isSpecializedIncomeTaxArea,
      isSpecializedBillingArea,
      isSpecializedPayrollArea,
      isSpecializedConsolidationArea,
      isSpecializedParallelLedgersArea,
      isSpecializedReturnsArea,
      isSpecializedPricingArea,
      requestKey,
    ],
  );

  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  const visibleState =
    state.key === requestKey
      ? state
      : {
          status: "loading" as const,
          data: undefined,
          error: undefined,
          key: requestKey,
        };
  const refs = useMemo(() => collectRefs(visibleState.data, arabic), [visibleState.data, arabic]);

  async function runAction(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!action || busy) return;
    if (!genericActions.includes(action)) {
      setActionMsg({
        ok: false,
        text: label(
          "This action is unavailable until its server controls are verified.",
          "هذا الإجراء غير متاح حتى التحقق من ضوابط الخادم.",
        ),
      });
      return;
    }
    setBusy(true);
    setActionMsg(null);
    try {
      const data = await callRpc(
        action,
        scopedArgs(action, scope, readArgs(action, e.currentTarget)),
        token,
      );
      setActionMsg({
        ok: true,
        text: label("Saved. The workspace has been refreshed.", "تم الحفظ وتحديث مساحة العمل."),
        data,
      });
      load();
    } catch (err) {
      setActionMsg({ ok: false, text: describeError(err, label) });
    } finally {
      setBusy(false);
    }
  }

  if (area.id === "fx" && fxRevaluationMigrationVerified)
    return <FxRevaluationWorkspace scope={scope} token={token} arabic={arabic} />;
  if (area.id === "financial-engines")
    return (
      <CalculationSuiteShell suite="financial-engines" scope={scope} token={token} arabic={arabic}>
        <FinancialEnginesWorkspace
          key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
          companyId={scope.company_id}
          arabic={arabic}
        />
      </CalculationSuiteShell>
    );
  if (area.id === "inventory-costing")
    return (
      <CalculationSuiteShell suite="inventory-costing" scope={scope} token={token} arabic={arabic}>
        <InventoryCostingWorkspace
          key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
          companyId={scope.company_id}
          arabic={arabic}
        />
      </CalculationSuiteShell>
    );
  if (area.id === "end-of-service")
    return (
      <CalculationSuiteShell suite="end-of-service" scope={scope} token={token} arabic={arabic}>
        <EndOfServiceWorkspace
          key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
          companyId={scope.company_id}
          arabic={arabic}
        />
      </CalculationSuiteShell>
    );
  if (area.id === "income-tax")
    return (
      <CalculationSuiteShell suite="income-tax" scope={scope} token={token} arabic={arabic}>
        <IncomeTaxWorkspace
          key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
          companyId={scope.company_id}
          arabic={arabic}
        />
      </CalculationSuiteShell>
    );
  if (area.id === "billing")
    return (
      <CalculationSuiteShell suite="billing" scope={scope} token={token} arabic={arabic}>
        <BillingWorkspace
          key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
          companyId={scope.company_id}
          arabic={arabic}
        />
      </CalculationSuiteShell>
    );
  if (area.id === "payroll")
    return (
      <CalculationSuiteShell suite="payroll" scope={scope} token={token} arabic={arabic}>
        <PayrollWorkspace
          key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
          companyId={scope.company_id}
          arabic={arabic}
        />
      </CalculationSuiteShell>
    );
  if (area.id === "consolidation")
    return (
      <CalculationSuiteShell suite="consolidation" scope={scope} token={token} arabic={arabic}>
        <ConsolidationWorkspace
          key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
          companyId={scope.company_id}
          arabic={arabic}
        />
      </CalculationSuiteShell>
    );
  if (area.id === "parallel-ledgers")
    return (
      <CalculationSuiteShell suite="parallel-ledgers" scope={scope} token={token} arabic={arabic}>
        <ParallelLedgersWorkspace
          key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
          companyId={scope.company_id}
          arabic={arabic}
        />
      </CalculationSuiteShell>
    );
  if (area.id === "pricing")
    return (
      <PricingWorkspace
        key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
        companyId={scope.company_id}
        arabic={arabic}
      />
    );
  if (area.id === "returns")
    return (
      <ReturnsWorkspace
        key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
        companyId={scope.company_id}
        arabic={arabic}
      />
    );
  if (area.id === "period-close")
    return (
      <PeriodCloseWorkspace
        key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}:${token}`}
        scope={scope}
        token={token}
        arabic={arabic}
        enabled={periodCloseMigrationVerified}
      />
    );
  if (area.id === "recurring")
    return (
      <>
        <RecurringJournalWorkspace
          key={`${scope.tenant_id}:${scope.company_id}:${scope.branch_id}:${token}`}
          scope={scope}
          token={token}
          arabic={arabic}
          enabled={recurringTemplateMigrationVerified}
        />
        {governedPostingMigrationVerified && (
          <GovernedPostingWorkspace
            scope={scope}
            token={token}
            arabic={arabic}
            defaultKind="recurring"
          />
        )}
      </>
    );
  if (area.id === "assets")
    return (
      <>
        <FixedAssetsWorkspace scope={scope} token={token} arabic={arabic} />
        {governedPostingMigrationVerified && (
          <GovernedPostingWorkspace
            scope={scope}
            token={token}
            arabic={arabic}
            defaultKind="depreciation"
          />
        )}
      </>
    );
  if (area.id === "procurement")
    return <ProcurementWorkspace scope={scope} token={token} arabic={arabic} />;
  if (area.id === "sales") return <SalesWorkspace scope={scope} token={token} arabic={arabic} />;
  if (area.id === "inventory")
    return (
      <>
        <InventoryWorkspace scope={scope} token={token} arabic={arabic} />
        {inventoryTransfersMigrationVerified && (
          <InventoryTransferWorkspace scope={scope} token={token} arabic={arabic} />
        )}
      </>
    );
  if (area.id === "chart")
    return (
      <ChartOfAccountsWorkspace
        tenantId={scope.tenant_id}
        companyId={scope.company_id}
        token={token}
        arabic={arabic}
      />
    );
  if (isSpecializedLeaseArea)
    return <LeasePostingWorkspace scope={scope} token={token} arabic={arabic} />;
  return (
    <section className="grid gap-4" aria-labelledby={`area-${area.id}`}>
      <h2 id={`area-${area.id}`} className="text-xl font-semibold">
        {label(area.en, area.ar)}
      </h2>
      {area.views.length > 1 && (
        <div role="tablist" className="flex flex-wrap gap-2">
          {area.views.map((v) => (
            <Button
              key={v}
              role="tab"
              aria-selected={v === view}
              size="sm"
              variant={v === view ? "default" : "outline"}
              onClick={() => {
                setView(v);
                setViewArgs({});
              }}
            >
              {rpcTitle(v)}
            </Button>
          ))}
        </div>
      )}
      {needsInput && view && (
        <form
          key={view}
          className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              setViewArgs(readArgs(view, e.currentTarget));
            } catch (err) {
              setState({
                status: "error",
                error: describeError(err, label),
                key: requestKey,
              });
            }
          }}
        >
          <ArgFields name={view} refs={refs} label={label} />
          <div className="flex items-end">
            <Button type="submit">{label("Run report", "عرض التقرير")}</Button>
          </div>
        </form>
      )}
      <div
        className="rounded-xl border bg-card p-4"
        aria-live="polite"
        aria-busy={!isOpenItemsView && visibleState.status === "loading"}
      >
        {isOpenItemsView ? (
          <OpenItemsWorkspace
            key={`${area.id}:${scope.tenant_id}:${scope.company_id}:${scope.branch_id}`}
            scope={scope}
            token={token}
            arabic={arabic}
            partnerKind={
              area.id === "receivables" ? "customer" : area.id === "payables" ? "supplier" : null
            }
          />
        ) : visibleState.status === "loading" && !visibleState.data ? (
          <p className="text-sm text-muted-foreground">{label("Loading…", "جارٍ التحميل…")}</p>
        ) : visibleState.status === "error" ? (
          <div role="alert" className="grid gap-3">
            <p className="text-sm text-destructive">{visibleState.error}</p>
            <Button variant="outline" size="sm" className="w-fit" onClick={() => load()}>
              {label("Try again", "إعادة المحاولة")}
            </Button>
          </div>
        ) : !ready ? (
          <p className="text-sm text-muted-foreground">
            {label(
              "Fill in the fields above to run this report.",
              "املأ الحقول أعلاه لعرض التقرير.",
            )}
          </p>
        ) : (
          <div className="grid gap-3">
            {view !== undefined &&
              budgetTaxViewTable(view, visibleState.data, arabic ? "ar" : "en") !== null && (
                <ReportExportButtons
                  table={budgetTaxViewTable(view, visibleState.data, arabic ? "ar" : "en")}
                  title={`${label(area.en, area.ar)} — ${rpcTitle(view)}`}
                  fileBase={`${area.id}-${view.replace(/^bmk_/, "").replace(/_/g, "-")}`}
                  arabic={arabic}
                  csvLabel={label("Export CSV", "تصدير CSV")}
                  xlsxLabel={label("Export Excel", "تصدير Excel")}
                  printLabel={label("Print", "طباعة")}
                />
              )}
            <Payload data={visibleState.data} arabic={arabic} label={label} />
          </div>
        )}
      </div>
      {financeDestinations.map((destination) => (
        <div
          key={destination}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm"
        >
          <p>
            {destination === "ar"
              ? label(
                  "Customer invoices, receipts and clearing use the typed workspace for currency and allocation checks.",
                  "تستخدم فواتير العملاء والقبوضات والتسويات مساحة العمل المخصصة للتحقق من العملة والتخصيصات.",
                )
              : label(
                  "Supplier invoices, payments and clearing use the typed workspace for currency and account checks.",
                  "تستخدم فواتير الموردين والمدفوعات والتسويات مساحة العمل المخصصة للتحقق من العملة والحسابات.",
                )}
          </p>
          <Button type="button" variant="outline" onClick={() => onNavigate(destination)}>
            {destination === "ar"
              ? label("Open customer invoices", "فتح فواتير العملاء")
              : label("Open supplier invoices", "فتح فواتير الموردين")}
          </Button>
        </div>
      ))}
      {blockedActions.includes("bmk_close_fiscal_year") && (
        <p role="note" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          {label(
            "Year close is unavailable until deployment confirms migration 0051 is applied. Existing historical carry-forwards still need review.",
            "إقفال السنة غير متاح حتى يؤكد النشر تطبيق الترحيل 0051. كما تتطلب الأرصدة المرحلة تاريخيًا مراجعة منفصلة.",
          )}
        </p>
      )}
      {blockedActions.some(isLegacyAutomaticPostingRpc) && (
        <p role="note" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          {label(
            "Automatic journal posting from this workspace is disabled until an independent server-side maker-checker flow is available and verified. This UI guard does not restrict direct RPC calls.",
            "تم إيقاف الترحيل التلقائي للقيود من مساحة العمل حتى يتوفر مسار اعتماد مستقل على الخادم ويتم التحقق منه. هذا الحاجز في الواجهة لا يقيّد استدعاءات RPC المباشرة.",
          )}
        </p>
      )}
      {blockedActions.some((action) =>
        [
          "bmk_approve_po",
          "bmk_receive_po",
          "bmk_invoice_po",
          "bmk_confirm_so",
          "bmk_deliver_so",
          "bmk_invoice_so",
        ].includes(action),
      ) && (
        <p role="note" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          {label(
            "Order approval, fulfillment, and invoicing are unavailable until deployment confirms migration 0054 is applied.",
            "اعتماد الطلبات وتنفيذها وفوترتها غير متاح حتى يؤكد النشر تطبيق الترحيل 0054.",
          )}
        </p>
      )}
      {genericActions.length > 0 && (
        <div className="grid gap-3 rounded-xl border bg-card p-4">
          <label className="grid gap-1 text-sm font-medium">
            {label("Action", "الإجراء")}
            <select
              className="rounded-md border bg-background p-2"
              value={action ?? ""}
              onChange={(e) => {
                setAction((e.target.value || null) as RpcName | null);
                setActionMsg(null);
              }}
            >
              <option value="">{label("Choose an action…", "اختر إجراءً…")}</option>
              {genericActions.map((a) => (
                <option key={a} value={a}>
                  {rpcTitle(a)}
                </option>
              ))}
            </select>
          </label>
          {action && (
            <form key={action} onSubmit={runAction} className="grid gap-3 sm:grid-cols-2">
              <ArgFields name={action} refs={refs} label={label} />
              <p className="text-xs text-muted-foreground sm:col-span-2">
                {label(
                  "Leave id empty to create a new record. Choose existing records from the suggestions.",
                  "اترك المعرّف فارغاً لإنشاء سجل جديد، واختر السجلات الموجودة من الاقتراحات.",
                )}
              </p>
              <Button disabled={busy} className="sm:col-span-2 sm:w-fit">
                {busy ? label("Please wait…", "يرجى الانتظار…") : rpcTitle(action)}
              </Button>
            </form>
          )}
          {actionMsg && (
            <div
              role={actionMsg.ok ? "status" : "alert"}
              className={actionMsg.ok ? "text-sm" : "text-sm text-destructive"}
            >
              {actionMsg.text}
            </div>
          )}
        </div>
      )}
      {area.id === "treasury" && governedPostingMigrationVerified && (
        <GovernedPostingWorkspace
          scope={scope}
          token={token}
          arabic={arabic}
          defaultKind="treasury_receipt"
        />
      )}
      {area.id === "treasury" && bankReconciliationMigrationVerified && (
        <BankReconciliationWorkspace scope={scope} token={token} arabic={arabic} />
      )}
      {area.id === "treasury" && !bankReconciliationMigrationVerified && (
        <p role="note" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          {label(
            "Bank reconciliation is unavailable until migration 0074 is applied and verified live.",
            "المطابقة البنكية غير متاحة حتى تطبيق الترحيل 0074 والتحقق منه حياً.",
          )}
        </p>
      )}
    </section>
  );
}

/** Group subscription and actual company activation are different sets. */
export function ModuleAdmin({
  scope,
  token,
  arabic,
  onSaved,
}: {
  scope: Scope;
  token: string;
  arabic: boolean;
  onSaved: () => void;
}) {
  const label: L = (en, ar) => (arabic ? ar : en);
  const [cat, setCat] = useState<ModuleCatalog | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const scopeKey = JSON.stringify([scope.tenant_id, scope.company_id, token]);
  const ready = loadedScope === scopeKey && cat !== null;
  useEffect(() => {
    const controller = new AbortController();
    setCat(null);
    setLoadedScope(null);
    setPicked([]);
    setErr(null);
    const args = { t: scope.tenant_id, c: scope.company_id };
    Promise.all([
      callRpc<ModuleCatalog>(
        "bmk_module_catalog",
        { t: scope.tenant_id },
        token,
        controller.signal,
      ),
      callRpc<CompanyEntitlements>("bmk_my_entitlements", args, token, controller.signal),
    ])
      .then(([catalog, entitlements]) => {
        if (controller.signal.aborted) return;
        const selected = companyModuleSelection(catalog, entitlements);
        setPicked(selected);
        setCat(catalog);
        setLoadedScope(scopeKey);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setErr(describeError(e, label));
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, reload]);
  if (err)
    return (
      <div role="alert" className="grid gap-2 rounded-xl border p-4 text-sm text-destructive">
        <p>{err}</p>
        <Button type="button" variant="outline" onClick={() => setReload((n) => n + 1)}>
          {label("Retry", "إعادة المحاولة")}
        </Button>
      </div>
    );
  if (!ready || !cat)
    return (
      <p aria-busy="true" className="text-sm text-muted-foreground">
        {label("Loading company activations…", "جارٍ تحميل تفعيلات الشركة…")}
      </p>
    );
  return (
    <form
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ready || busy) return;
        setBusy(true);
        setMsg(null);
        try {
          const allowed = new Set(cat.modules.filter((m) => m.enabled).map((m) => m.code));
          await callRpc(
            "bmk_set_company_modules",
            {
              t: scope.tenant_id,
              c: scope.company_id,
              p_enabled: picked.filter((code) => allowed.has(code)),
            },
            token,
          );
          setLoadedScope(null);
          setReload((n) => n + 1);
          setMsg(label("Modules updated for this company.", "تم تحديث الوحدات لهذه الشركة."));
          onSaved();
        } catch (x: unknown) {
          setMsg(describeError(x, label));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="text-xl font-semibold">
        {label("Modules for this company", "وحدات هذه الشركة")}
      </h2>
      <p className="text-sm text-muted-foreground">
        {label(
          "Only modules included in your group subscription can be switched on. Current selections are for this company.",
          "يمكن تفعيل الوحدات المشمولة في اشتراك المجموعة فقط. الاختيارات الحالية تخص هذه الشركة.",
        )}
      </p>
      <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">{label("Modules", "الوحدات")}</legend>
        {cat.modules.map((m) => (
          <label key={m.code} className="flex items-center gap-2 rounded-md border p-2 text-sm">
            <input
              type="checkbox"
              disabled={!m.enabled}
              checked={m.enabled && picked.includes(m.code)}
              onChange={(e) =>
                setPicked((p) =>
                  e.target.checked ? [...new Set([...p, m.code])] : p.filter((x) => x !== m.code),
                )
              }
            />
            <span className="min-w-0 flex-1">{m.name}</span>
            <span className="text-xs text-muted-foreground">
              {m.enabled ? m.category : label("Not subscribed", "غير مشمولة بالاشتراك")}
            </span>
          </label>
        ))}
      </fieldset>
      {msg && (
        <p role="status" className="text-sm">
          {msg}
        </p>
      )}
      <Button disabled={busy} className="w-fit">
        {busy ? label("Saving…", "جارٍ الحفظ…") : label("Save modules", "حفظ الوحدات")}
      </Button>
    </form>
  );
}
