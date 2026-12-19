import { describe, expect, it } from "vitest";
import {
  budgetTaxViewTable,
  budgetsRegisterTable,
  budgetVsActualTable,
  taxCodesTable,
  vatReturnTable,
} from "@/lib/bmk/budgetTaxReports";
import { reportCsv } from "@/lib/bmk/financialWorkspace";

const ACCT = "00000000-0000-4000-8000-0000000000a1";

describe("budgets register export table", () => {
  const data = {
    budgets: [
      {
        id: "b1",
        code: "BUD-2026",
        name: "FY2026",
        fiscal_year_id: "fy",
        status: "APPROVED",
        version: 2,
      },
      { id: "b2", code: "BUD-X", name: "Draft", fiscal_year_id: "fy", status: "DRAFT", version: 1 },
    ],
    accounts: [],
    periods: [],
  };
  it("localises status in both languages", () => {
    expect(budgetsRegisterTable(data, "en").rows[0]).toEqual([
      "BUD-2026",
      "FY2026",
      "Approved",
      "2",
    ]);
    const ar = budgetsRegisterTable(data, "ar");
    expect(ar.headers[0]).toBe("الرمز");
    expect(ar.rows[1]?.[2]).toBe("مسودة");
  });
  it("tolerates malformed payloads", () => {
    expect(budgetsRegisterTable(null, "en").rows).toEqual([]);
    expect(budgetsRegisterTable({ budgets: "nope" }, "en").rows).toEqual([]);
  });
});

describe("budget vs actual export table", () => {
  const data = {
    budget_id: "b1",
    from: "2026-01-01",
    to: "2026-03-31",
    total_budget: 9007199254740993,
    total_actual: 1,
    lines: [
      {
        code: "4100",
        name: "Sales",
        category: "REVENUE",
        budget: "9007199254740993.1234",
        actual: "9007199254740993.1234",
        variance: "0.0000",
        variance_pct: "0.00",
      },
      {
        code: "5100",
        name: "Rent",
        category: "EXPENSE",
        budget: "100.00",
        actual: "130.50",
        variance: "30.50",
        variance_pct: "30.50",
      },
      {
        code: "5200",
        name: "New",
        category: "EXPENSE",
        budget: "0.00",
        actual: "10.00",
        variance: "10.00",
        variance_pct: null,
      },
    ],
  };
  it("preserves exact decimals and re-sums displayed lines, ignoring numeric payload totals", () => {
    const en = budgetVsActualTable(data, "en");
    expect(en.rows[0]?.[3]).toBe("9007199254740993.1234");
    expect(en.rows[2]?.[6]).toBe("—");
    const total = en.rows[3];
    expect(total?.[0]).toBe("Total of displayed lines");
    expect(total?.[3]).toBe("9007199254741093.1234");
    expect(total?.[4]).toBe("9007199254741133.6234");
    expect(total?.[5]).toBe("40.5000");
    expect(en.numericColumns).toEqual([3, 4, 5, 6]);
  });
  it("localises categories in Arabic", () => {
    const ar = budgetVsActualTable(data, "ar");
    expect(ar.rows[0]?.[2]).toBe("إيرادات");
    expect(ar.rows[3]?.[0]).toBe("إجمالي السطور المعروضة");
  });
});

describe("tax codes export table", () => {
  const data = {
    company_country: "AE",
    can_manage: true,
    accounts: [{ id: ACCT, code: "2130", name: "VAT payable" }],
    codes: [
      {
        id: "t1",
        code: "VAT5",
        name: "VAT 5%",
        kind: "OUTPUT",
        rate: "5.00",
        country: "AE",
        account_id: ACCT,
      },
      {
        id: "t2",
        code: "WHT",
        name: "Withholding",
        kind: "WITHHOLDING",
        rate: "0.00",
        country: null,
        account_id: "missing",
      },
    ],
  };
  it("resolves the tax account and localises kind", () => {
    const en = taxCodesTable(data, "en");
    expect(en.rows[0]).toEqual([
      "VAT5",
      "VAT 5%",
      "Output tax",
      "5.00",
      "AE",
      "2130 — VAT payable",
    ]);
    expect(en.rows[1]?.[4]).toBe("—");
    expect(en.rows[1]?.[5]).toBe("—");
    expect(taxCodesTable(data, "ar").rows[1]?.[2]).toBe("استقطاع");
  });
});

describe("VAT return export table", () => {
  const data = {
    from: "2026-01-01",
    to: "2026-03-31",
    output_tax: "500.00",
    input_tax: "200.00",
    withholding: "10.00",
    net_payable: "300.00",
    output_base: "10000.00",
    input_base: "4000.00",
    by_code: [
      {
        code: "VAT5",
        name: "VAT 5%",
        kind: "OUTPUT",
        rate: "5.00",
        base: "10000.00",
        tax: "500.00",
      },
      {
        code: "VAT5IN",
        name: "Input VAT",
        kind: "INPUT",
        rate: "5.00",
        base: "4000.00",
        tax: "200.00",
      },
    ],
  };
  it("exports by-code rows plus the displayed summary", () => {
    const en = vatReturnTable(data, "en");
    expect(en.rows).toHaveLength(6);
    expect(en.rows[2]).toEqual(["Output tax", "", "", "", "10000.00", "500.00"]);
    expect(en.rows[5]).toEqual(["Net payable", "", "", "", "—", "300.00"]);
    expect(en.numericColumns).toEqual([3, 4, 5]);
    const ar = vatReturnTable(data, "ar");
    expect(ar.rows[5]?.[0]).toBe("الصافي المستحق");
    const csv = reportCsv(en.headers, en.rows, en.numericColumns);
    expect(csv).toContain("Net payable");
  });
  it("omits summary rows absent from the payload", () => {
    expect(vatReturnTable({ by_code: [] }, "en").rows).toEqual([]);
  });
});

describe("view dispatch", () => {
  it("maps only the four budgets/tax views", () => {
    expect(budgetTaxViewTable("bmk_budget_workspace", {}, "en")).not.toBeNull();
    expect(budgetTaxViewTable("bmk_budget_vs_actual", {}, "en")).not.toBeNull();
    expect(budgetTaxViewTable("bmk_tax_workspace", {}, "en")).not.toBeNull();
    expect(budgetTaxViewTable("bmk_vat_return", {}, "en")).not.toBeNull();
    expect(budgetTaxViewTable("bmk_calc_tax", 42, "en")).toBeNull();
    expect(budgetTaxViewTable("bmk_chart_workspace", {}, "en")).toBeNull();
  });
});
