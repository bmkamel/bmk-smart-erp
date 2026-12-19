import { describe, expect, it } from "vitest";
import {
  governedPostingRegisterTable,
  periodCloseReadinessTable,
  recurringTemplatesTable,
  type PeriodCloseCaseReport,
  type PeriodCloseSnapshotReport,
} from "@/lib/bmk/coreAccountingReports";
import { reportCsv } from "@/lib/bmk/financialWorkspace";

const PERIOD_ID = "00000000-0000-4000-8000-000000000001";

describe("governed posting register export table", () => {
  const requests = [
    {
      kind: "depreciation",
      period_id: PERIOD_ID,
      posting_date: "2026-12-31",
      description: "December depreciation",
      total: "9007199254740993.1234",
      status: "POSTED",
    },
    {
      kind: "treasury_receipt",
      period_id: PERIOD_ID,
      posting_date: "2026-12-15",
      description: "=HYPERLINK(1)",
      total: "12.50",
      status: "SUBMITTED",
    },
  ];
  const periods = [{ id: PERIOD_ID, code: "2026-12" }];

  it("localises headers, kinds and statuses in both languages", () => {
    const en = governedPostingRegisterTable(requests, periods, "en");
    expect(en.headers).toEqual([
      "Kind",
      "Fiscal period",
      "Posting date",
      "Description",
      "Total",
      "Status",
    ]);
    expect(en.rows[0]).toEqual([
      "Depreciation",
      "2026-12",
      "2026-12-31",
      "December depreciation",
      "9007199254740993.1234",
      "Posted",
    ]);
    expect(en.rows[1]?.[0]).toBe("Treasury receipt");
    expect(en.rows[1]?.[5]).toBe("Submitted");
    expect(en.numericColumns).toEqual([4]);

    const ar = governedPostingRegisterTable(requests, periods, "ar");
    expect(ar.headers).toEqual([
      "النوع",
      "الفترة المالية",
      "تاريخ الترحيل",
      "الوصف",
      "الإجمالي",
      "الحالة",
    ]);
    expect(ar.rows[0]?.[0]).toBe("إهلاك");
    expect(ar.rows[0]?.[5]).toBe("مُرحَّل");
    expect(ar.rows[1]?.[5]).toBe("مُقدَّم للمراجعة");
  });

  it("preserves exact decimals and sums the displayed total exactly", () => {
    const { rows } = governedPostingRegisterTable(requests, periods, "en");
    expect(rows[0]?.[4]).toBe("9007199254740993.1234");
    expect(rows[1]?.[4]).toBe("12.50");
    expect(rows[2]).toEqual([
      "Total of displayed requests",
      "",
      "",
      "",
      "9007199254741005.6234",
      "",
    ]);
  });

  it("returns headers only for empty data and passes unknown codes through", () => {
    expect(governedPostingRegisterTable([], periods, "ar").rows).toEqual([]);
    const { rows } = governedPostingRegisterTable(
      [
        {
          kind: "manual_adjustment",
          period_id: "unknown-period",
          posting_date: "2026-12-01",
          description: "Legacy",
          total: "1",
          status: "LEGACY_STATE",
        },
      ],
      periods,
      "en",
    );
    expect(rows[0]).toEqual([
      "manual_adjustment",
      "—",
      "2026-12-01",
      "Legacy",
      "1",
      "LEGACY_STATE",
    ]);
  });

  it("neutralises spreadsheet formulas in the CSV form", () => {
    const { headers, rows, numericColumns } = governedPostingRegisterTable(requests, periods, "en");
    const csv = reportCsv(headers, rows, numericColumns);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"\'=HYPERLINK(1)"');
    expect(csv).toContain('"9007199254740993.1234"');
  });
});

describe("period-close readiness export table", () => {
  const snapshot: PeriodCloseSnapshotReport = {
    starts_on: "2026-12-01",
    ends_on: "2026-12-31",
    is_open: true,
    year_closed: false,
    pending_journals: 2,
    posted_journals: 41,
    invalid_posted_journals: 0,
    misdated_posted_journals: 1,
    earlier_open_periods: 0,
    pending_fx_runs: 3,
    automated_checks_pass: false,
  };
  const cases: PeriodCloseCaseReport[] = [
    {
      display_code: "PC-2026-12",
      status: "OPEN",
      prepared_at: "2026-12-19T10:00:00Z",
      reviewed_at: null,
      tasks: [
        {
          code: "BANK_RECONCILIATION",
          evidence: "Statement ref BR-12",
          attested_at: "2026-12-19T11:00:00Z",
        },
        { code: "POSTING_CUTOFF", evidence: null, attested_at: null },
      ],
    },
  ];

  it("exports automated checks, case summary and task evidence as displayed", () => {
    const en = periodCloseReadinessTable(snapshot, cases, "2026-12", "en");
    expect(en.headers).toEqual([
      "Section",
      "Item",
      "Result",
      "Evidence / detail",
      "Attested or reviewed at",
    ]);
    expect(en.rows[0]).toEqual([
      "Automated checks",
      "Fiscal period",
      "2026-12",
      "2026-12-01 — 2026-12-31",
      "",
    ]);
    expect(en.rows).toContainEqual(["Automated checks", "Pending journals", "2", "", ""]);
    expect(en.rows).toContainEqual(["Automated checks", "Posted journals", "41", "", ""]);
    expect(en.rows).toContainEqual([
      "Automated checks",
      "Automated checks result",
      "Checks block review",
      "",
      "",
    ]);
    expect(en.rows).toContainEqual([
      "Readiness case",
      "PC-2026-12",
      "Open",
      "Tasks attested: 1 of 2 · Prepared at 2026-12-19T10:00:00Z",
      "",
    ]);
    expect(en.rows).toContainEqual([
      "PC-2026-12",
      "Bank reconciliation",
      "Attested",
      "Statement ref BR-12",
      "2026-12-19T11:00:00Z",
    ]);
    expect(en.rows).toContainEqual(["PC-2026-12", "Posting cutoff", "Missing", "", ""]);
    expect(en.numericColumns).toEqual([]);
  });

  it("localises the readiness report in Arabic", () => {
    const ar = periodCloseReadinessTable(snapshot, cases, "2026-12", "ar");
    expect(ar.headers).toEqual([
      "القسم",
      "البند",
      "النتيجة",
      "الدليل / التفصيل",
      "تاريخ التوثيق أو المراجعة",
    ]);
    expect(ar.rows).toContainEqual(["الفحوصات الآلية", "قيود معلقة", "2", "", ""]);
    expect(ar.rows).toContainEqual([
      "الفحوصات الآلية",
      "نتيجة الفحوصات الآلية",
      "الفحوصات تمنع المراجعة",
      "",
      "",
    ]);
    expect(ar.rows).toContainEqual([
      "PC-2026-12",
      "مطابقة البنك",
      "موثق",
      "Statement ref BR-12",
      "2026-12-19T11:00:00Z",
    ]);
    expect(ar.rows).toContainEqual(["PC-2026-12", "إيقاف الترحيل للفترة", "مفقود", "", ""]);
  });

  it("returns headers only when nothing is loaded", () => {
    const empty = periodCloseReadinessTable(null, [], "", "en");
    expect(empty.rows).toEqual([]);
    expect(empty.headers).toHaveLength(5);
  });
});

describe("recurring templates register export table", () => {
  const templates = [
    {
      code: "RENT",
      name: "Office rent",
      frequency: "MONTHLY",
      next_run: "2027-01-01",
      active: true,
      lines: 2,
      runs: 11,
    },
    {
      code: "AUDIT-FEE",
      name: "Annual audit fee",
      frequency: "YEARLY",
      next_run: null,
      active: false,
      lines: 3,
      runs: 1,
    },
  ];

  it("localises headers, frequency and status and totals lines and runs", () => {
    const en = recurringTemplatesTable(templates, "en");
    expect(en.headers).toEqual([
      "Code",
      "Name",
      "Frequency",
      "Lines",
      "Runs",
      "Status",
      "Next run",
    ]);
    expect(en.rows[0]).toEqual([
      "RENT",
      "Office rent",
      "Monthly",
      "2",
      "11",
      "Active",
      "2027-01-01",
    ]);
    expect(en.rows[1]).toEqual([
      "AUDIT-FEE",
      "Annual audit fee",
      "Yearly",
      "3",
      "1",
      "Inactive",
      "—",
    ]);
    expect(en.rows[2]).toEqual(["", "Total of displayed templates", "", "5", "12", "", ""]);
    expect(en.numericColumns).toEqual([3, 4]);

    const ar = recurringTemplatesTable(templates, "ar");
    expect(ar.headers).toEqual([
      "الرمز",
      "الاسم",
      "التكرار",
      "الأسطر",
      "مرات التشغيل",
      "الحالة",
      "التشغيل التالي",
    ]);
    expect(ar.rows[0]?.[2]).toBe("شهري");
    expect(ar.rows[0]?.[5]).toBe("نشط");
    expect(ar.rows[1]?.[5]).toBe("غير نشط");
    expect(ar.rows[2]?.[1]).toBe("إجمالي القوالب المعروضة");
  });

  it("returns headers only for empty data", () => {
    expect(recurringTemplatesTable([], "en").rows).toEqual([]);
    expect(recurringTemplatesTable([], "ar").rows).toEqual([]);
  });
});
