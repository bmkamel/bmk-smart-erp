import { describe, expect, it } from "vitest";
import {
  bankStatementTable,
  fixedAssetsRegisterTable,
  leaseRequestsTable,
  leaseScheduleTable,
} from "@/lib/bmk/financeReports";
import { reportCsv } from "@/lib/bmk/financialWorkspace";

const CAT = "00000000-0000-4000-8000-0000000000c1";
const ACCT = "00000000-0000-4000-8000-0000000000a1";

describe("fixed assets register export table", () => {
  const assets = [
    {
      code: "FA-1",
      display_code: "FA/2026/1",
      name: "=HYPERLINK(1)",
      category_id: CAT,
      acquisition_date: "2026-01-15",
      cost: "9007199254740993.1234",
      accumulated_depreciation: "12.50",
      nbv: "9007199254740980.6234",
      status: "ACTIVE",
    },
    {
      code: "FA-2",
      display_code: null,
      name: "Van",
      category_id: "missing",
      acquisition_date: "2025-06-01",
      cost: "100.00",
      accumulated_depreciation: "100.00",
      nbv: "0.00",
      status: "FULLY_DEPRECIATED",
    },
  ];
  const categories = [{ id: CAT, name: "Machinery" }];

  it("localises, preserves exact decimals and totals displayed rows", () => {
    const en = fixedAssetsRegisterTable(assets, categories, "en");
    expect(en.rows[0]).toEqual([
      "FA/2026/1",
      "=HYPERLINK(1)",
      "Machinery",
      "2026-01-15",
      "9007199254740993.1234",
      "12.50",
      "9007199254740980.6234",
      "Active",
    ]);
    expect(en.rows[1]?.[2]).toBe("—");
    expect(en.rows[1]?.[7]).toBe("Fully depreciated");
    expect(en.rows[2]?.[0]).toBe("Total of displayed assets");
    expect(en.rows[2]?.[4]).toBe("9007199254741093.1234");
    expect(en.numericColumns).toEqual([4, 5, 6]);

    const ar = fixedAssetsRegisterTable(assets, categories, "ar");
    expect(ar.headers[0]).toBe("الرمز");
    expect(ar.rows[0]?.[7]).toBe("نشط");
    expect(ar.rows[2]?.[0]).toBe("إجمالي الأصول المعروضة");
  });

  it("guards CSV formula injection and handles empty data", () => {
    const en = fixedAssetsRegisterTable(assets, categories, "en");
    expect(reportCsv(en.headers, en.rows, en.numericColumns)).toContain("'=HYPERLINK(1)");
    expect(fixedAssetsRegisterTable([], categories, "en").rows).toEqual([]);
  });
});

describe("lease schedule and requests export tables", () => {
  it("exports next schedule lines with null-safe totals", () => {
    const table = leaseScheduleTable(
      [
        {
          code: "L-1",
          name: "Office",
          status: "ACTIVE",
          schedule_period_no: 3,
          due_date: "2027-01-01",
          payment: "1050",
          interest: "50.0000",
          principal: "1000.0000",
          amortization: "900.0000",
        },
        {
          code: "L-2",
          name: "Warehouse",
          status: "DRAFT",
          schedule_period_no: null,
          due_date: null,
          payment: null,
          interest: null,
          principal: null,
          amortization: null,
        },
      ],
      "ar",
    );
    expect(table.headers[0]).toBe("الرمز");
    expect(table.rows[0]?.[2]).toBe("نشط");
    expect(table.rows[1]?.[2]).toBe("DRAFT");
    expect(table.rows[1]?.[5]).toBe("—");
    expect(table.rows[2]?.[5]).toBe("1050");
    expect(table.numericColumns).toEqual([5, 6, 7, 8]);
    expect(leaseScheduleTable([], "en").rows).toEqual([]);
  });

  it("exports approval requests with localised statuses", () => {
    const table = leaseRequestsTable(
      [
        {
          lease_code: "L-1",
          period_code: "2026-12",
          schedule_period_no: 3,
          status: "POSTED",
          requested_at: "2026-12-01T00:00:00Z",
          approved_at: "2026-12-02T00:00:00Z",
          posted_at: null,
        },
      ],
      "en",
    );
    expect(table.rows[0]).toEqual([
      "L-1",
      "2026-12",
      "3",
      "Posted",
      "2026-12-01T00:00:00Z",
      "2026-12-02T00:00:00Z",
      "—",
    ]);
  });
});

describe("bank statement export table", () => {
  it("exports lines with matched and unmatched exact totals", () => {
    const table = bankStatementTable(
      [
        {
          cash_account_id: ACCT,
          txn_date: "2026-12-01",
          description: "Receipt",
          reference: "R1",
          amount: "1000.1",
          matched_journal_id: "00000000-0000-4000-8000-0000000000b1",
          matched_line_no: 2,
        },
        {
          cash_account_id: ACCT,
          txn_date: "2026-12-02",
          description: "",
          reference: "",
          amount: "-25.2",
          matched_journal_id: null,
          matched_line_no: null,
        },
      ],
      [{ id: ACCT, code: "BNK1", name: "Main bank" }],
      "en",
    );
    expect(table.rows[0]).toEqual([
      "BNK1 — Main bank",
      "2026-12-01",
      "Receipt",
      "R1",
      "1000.1",
      "Matched",
      "2",
    ]);
    expect(table.rows[1]?.[5]).toBe("Unmatched");
    expect(table.rows.slice(2).map((r) => [r[0], r[4]])).toEqual([
      ["Total of displayed lines", "974.9"],
      ["Matched total", "1000.1"],
      ["Unmatched total", "-25.2"],
    ]);
    expect(bankStatementTable([], [], "ar").rows).toEqual([]);
  });
});
