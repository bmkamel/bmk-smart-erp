import { describe, expect, it } from "vitest";
import {
  validDate,
  validateRange,
  verifiedPeriod,
  sequenceValue,
  numberingArgs,
  csvCell,
  reportCsv,
  statementSchema,
  cashFlowSchema,
  dimensionSchema,
  trialBalanceSchema,
  settingsSchema,
  decimalTextSum,
  decimalTextEqual,
  decimalTextSubtract,
} from "@/lib/bmk/financialWorkspace";
import { financialReportModel } from "@/components/erp/FinancialReports";
import { FinancialReports } from "@/components/erp/FinancialReports";
import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { decimalTextCompare } from "@/lib/bmk/decimalText";
import { reportDocumentHtml } from "@/lib/bmk/reportExport";

describe("financial report input and output integrity", () => {
  it("compares arbitrary precision decimals without IEEE-754 loss", () => {
    expect(decimalTextCompare("9007199254740993.0001", "9007199254740993.0002")).toBe(-1);
    expect(decimalTextCompare("-9007199254740993.0002", "-9007199254740993.0001")).toBe(-1);
    expect(decimalTextCompare("+001.2300", "1.23")).toBe(0);
  });
  it("offers trial balance now that migration 0052 is applied live and its flag enabled", () => {
    render(
      createElement(FinancialReports, {
        scope: {
          tenant_id: "tenant",
          company_id: "company",
          branch_id: "branch",
          company_name: "Demo",
        },
        token: "token",
        arabic: false,
      }),
    );
    expect(screen.getByRole("option", { name: "Trial balance" })).toBeInTheDocument();
    expect(
      screen.queryByText(/stays unavailable until deployment confirms/),
    ).not.toBeInTheDocument();
  });

  it("accepts leap day", () => expect(validDate("2028-02-29")).toBe(true));
  it("rejects invalid or noncanonical dates", () => {
    for (const v of ["2026-02-29", "2026-04-31", "2026-13-01", "2026-1-01", "0000-01-01", ""])
      expect(validDate(v)).toBe(false);
  });
  it("rejects reversed ranges", () =>
    expect(() => validateRange("2026-12-31", "2026-01-01")).toThrow());
  it("accepts one day", () =>
    expect(validateRange("2026-12-11", "2026-12-11")).toEqual({
      p_from: "2026-12-11",
      p_to: "2026-12-11",
    }));
  it("rejects results from another period", () =>
    expect(() =>
      verifiedPeriod({ from: "2026-01-01", to: "2026-01-31" }, "2026-02-01", "2026-02-28"),
    ).toThrow());
  it("retains exact amounts in cash report", () => {
    const d = {
      from: "2026-01-01",
      to: "2026-01-31",
      operating: "9007199254740993.1234",
      investing: "0",
      financing: "0",
      net_change: "9007199254740993.1234",
      opening_cash: "0",
      closing_cash: "9007199254740993.1234",
      reconciles: true,
      lines: [],
    };
    expect(cashFlowSchema.parse(d).closing_cash).toBe(d.closing_cash);
    expect(() =>
      cashFlowSchema.parse({ ...d, closing_cash: Number("9007199254740993") }),
    ).toThrow();
  });
  it("rejects missing reconciliation metadata", () =>
    expect(() => statementSchema.parse({ from: "2026-01-01", to: "2026-01-31" })).toThrow());
  it("preserves unassigned dimensions", () =>
    expect(
      dimensionSchema.parse({
        from: "2026-01-01",
        to: "2026-01-31",
        dimension: "cost_center",
        rows: [{ key: null, debit: "12.345", credit: "0", balance: "12.345" }],
      }).rows[0]?.key,
    ).toBeNull());
  it("sums decimal text exactly beyond JavaScript safe integer precision", () => {
    expect(decimalTextSum(["9007199254740993.10", "0.02", "-1.12"])).toBe("9007199254740992");
    expect(decimalTextSubtract("0", "100.10")).toBe("-100.1");
    expect(decimalTextEqual("+00100.100", "100.1")).toBe(true);
  });
  it("validates the posted-only trial balance report contract", () => {
    const data = {
      from: "2026-01-01",
      to: "2026-01-31",
      total_debit: "100.10",
      total_credit: "100.10",
      balanced: true,
      lines: [
        {
          code: "1000",
          name: "Cash",
          category: "asset",
          debit: "100.10",
          credit: "0",
          balance: "100.10",
        },
        {
          code: "3000",
          name: "Capital",
          category: "equity",
          debit: "0",
          credit: "100.10",
          balance: "-100.10",
        },
      ],
    };
    expect(trialBalanceSchema.parse(data).lines).toHaveLength(2);
    const report = financialReportModel(
      "trial-balance",
      data,
      "2026-01-01",
      "2026-01-31",
      false,
      "cost_center",
    );
    expect(report.checks[0]?.passed).toBe(true);
    expect(report.tables[1]?.rows[1]?.[5]).toBe("-100.10");
    expect(() =>
      financialReportModel(
        "trial-balance",
        { ...data, total_debit: "100.09" },
        "2026-01-01",
        "2026-01-31",
        false,
        "cost_center",
      ),
    ).toThrow();
    expect(() =>
      financialReportModel(
        "trial-balance",
        { ...data, lines: [{ ...data.lines[0], balance: "100" }, data.lines[1]] },
        "2026-01-01",
        "2026-01-31",
        false,
        "cost_center",
      ),
    ).toThrow();
  });
  it("rejects unsupported dimensions", () =>
    expect(() =>
      dimensionSchema.parse({ from: "2026-01-01", to: "2026-01-31", dimension: "bad", rows: [] }),
    ).toThrow());
  it("keeps CSV decimal text unchanged", () =>
    expect(csvCell("-9007199254740993.1234", true)).toBe('"-9007199254740993.1234"'));
  it("quotes CSV text and prevents formula injection", () => {
    expect(csvCell('A,"B"')).toBe('"A,""B"""');
    expect(csvCell("=1+1")).toBe('"\'=1+1"');
    expect(csvCell("  @SUM(A1)")).toBe('"\'  @SUM(A1)"');
  });
  it("rejects invalid numeric CSV values", () => expect(() => csvCell("=1+1", true)).toThrow());
  it("rejects mismatched columns", () =>
    expect(() => reportCsv(["A", "B"], [["x"]], [])).toThrow());
  it("writes BOM and CRLF, keeps all rows", () =>
    expect(
      reportCsv(
        ["A", "B"],
        [
          ["x", "1.000"],
          ["y", "2.000"],
        ],
        [1],
      ),
    ).toBe('\uFEFF"A","B"\r\n"x","1.000"\r\n"y","2.000"'));
  it("exports escaped bilingual report documents without interpreting report data as markup", () => {
    const html = reportDocumentHtml(
      "ميزان <تجريبي>",
      ["الحساب", "الرصيد"],
      [["<script>alert(1)</script>", "9007199254740993.1234"]],
      "rtl",
    );
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("9007199254740993.1234");
    expect(html).not.toContain("<script>alert(1)</script>");
  });
  it("rejects malformed report rows before exporting documents", () => {
    expect(() => reportDocumentHtml("Report", ["A", "B"], [["one"]], "ltr")).toThrow();
  });
});
describe("configuration integrity", () => {
  it("rejects unsafe sequence numbers from JSON", () =>
    expect(sequenceValue(9007199254740992)).toBeNull());
  it("preserves exact bigint sequence strings", () =>
    expect(sequenceValue("9007199254740993")).toBe("9007199254740993"));
  it("rejects zero, negative and out-of-range sequence", () => {
    for (const v of ["0", "-1", "9223372036854775808", "1e3"]) expect(sequenceValue(v)).toBeNull();
  });
  it("validates numbering padding", () =>
    expect(() =>
      numberingArgs({
        entity_type: "customer",
        prefix: "C",
        suffix: "",
        separator: "-",
        pad: "0",
        next: "1",
      }),
    ).toThrow());
  it("transports bigint as text", () =>
    expect(
      numberingArgs({
        entity_type: "customer",
        prefix: "C",
        suffix: "",
        separator: "-",
        pad: "6",
        next: "9007199254740993",
      }).p_seq_start,
    ).toBe("9007199254740993"));
  it("rejects missing functional currency", () =>
    expect(() => settingsSchema.parse({ company_id: "c", base_currency: null })).toThrow());
});
