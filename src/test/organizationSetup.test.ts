import { describe, expect, it } from "vitest";
import { validateCompanySetupInput, type CompanySetupInput } from "@/lib/bmk/organizationSetup";
import { planChartCsvImport, CHART_CSV_TEMPLATE } from "@/lib/bmk/chartImport";
import { requestWorkspaceAfterInviteClaim } from "@/lib/bmk/sessionBootstrap";

const validCompany: CompanySetupInput = {
  groupId: "11111111-1111-4111-8111-111111111111",
  companyCode: "ACME-01",
  companyName: "Acme Trading",
  baseCurrency: "AED",
  branchCode: "MAIN",
  branchName: "Head Office",
  countryCode: "AE",
  taxRegime: "VAT",
  fiscalCalendar: "JAN-DEC",
  fiscalYearCode: "2026",
  startsOn: "2026-01-01",
  endsOn: "2026-12-31",
};

describe("organization setup input", () => {
  it("accepts a scoped company and twelve-month fiscal year", () => {
    expect(validateCompanySetupInput(validCompany, [])).toEqual([]);
  });

  it("rejects duplicate company codes, invalid currencies and incomplete fiscal ranges", () => {
    expect(validateCompanySetupInput(validCompany, ["acme-01"])).toContain("companyCodeDuplicate");
    expect(validateCompanySetupInput({ ...validCompany, baseCurrency: "USDX" }, [])).toContain(
      "baseCurrency",
    );
    expect(validateCompanySetupInput({ ...validCompany, startsOn: "2026-02-30" }, [])).toContain(
      "fiscalDates",
    );
    expect(validateCompanySetupInput({ ...validCompany, endsOn: "2027-01-31" }, [])).toContain(
      "fiscalDates",
    );
  });
});

describe("invitation-aware session bootstrap", () => {
  it("claims matching invitations before resolving company scopes", async () => {
    const calls: string[] = [];
    const request = async (path: string) => {
      calls.push(path);
      return path.endsWith("bmk_session") ? { scopes: ["company"] } : 1;
    };
    await expect(requestWorkspaceAfterInviteClaim(request, "token")).resolves.toEqual({
      scopes: ["company"],
    });
    expect(calls).toEqual(["/rest/v1/rpc/bmk_claim_invite", "/rest/v1/rpc/bmk_session"]);
  });

  it("fails closed when invitation claiming does not complete", async () => {
    const request = async (path: string) => {
      if (path.endsWith("bmk_claim_invite")) throw new Error("claim unavailable");
      return { scopes: [] };
    };
    await expect(requestWorkspaceAfterInviteClaim(request, "token")).rejects.toThrow(
      "claim unavailable",
    );
  });
});

describe("company chart CSV import preview", () => {
  it("provides an Excel-compatible blank template with an explicit header", () => {
    expect(CHART_CSV_TEMPLATE).toBe("code,name,parent_code,category,active\r\n");
  });

  it("orders a five-level chart by parent before child and preserves quoted commas", () => {
    const csv = [
      "code,name,parent_code,category,active",
      '1000,"Assets, current",,ASSET,false',
      '11111,"Operating, bank",1111,ASSET,true',
      "1100,Assets,1000,ASSET,false",
      "1110,Current assets,1100,ASSET,false",
      "1111,Cash,1110,ASSET,false",
    ].join("\n");
    const plan = planChartCsvImport(csv, []);
    expect(plan.map(({ code, depth }) => [code, depth])).toEqual([
      ["1000", 1],
      ["1100", 2],
      ["1110", 3],
      ["1111", 4],
      ["11111", 5],
    ]);
    expect(plan.find((row) => row.code === "1000")?.name).toBe("Assets, current");
  });

  it("rejects duplicates, unknown parents, mismatched categories and hierarchy cycles before writes", () => {
    expect(() =>
      planChartCsvImport(
        "code,name,parent_code,category,active\n1000,A,,ASSET,true\n1000,B,,ASSET,true",
        [],
      ),
    ).toThrow("csv_duplicate");
    expect(() =>
      planChartCsvImport("code,name,parent_code,category,active\n1000,A,9999,ASSET,true", []),
    ).toThrow("csv_parent:");
    expect(() =>
      planChartCsvImport(
        "code,name,parent_code,category,active\n1000,A,1100,ASSET,true\n1100,B,1000,ASSET,true",
        [],
      ),
    ).toThrow("csv_cycle:");
    expect(() =>
      planChartCsvImport(
        "code,name,parent_code,category,active\n1000,A,,ASSET,true\n1100,B,1000,LIABILITY,true",
        [],
      ),
    ).toThrow("csv_parent_category:");
    expect(() =>
      planChartCsvImport("code,name,parent_code,category,active\n1000,A,,ASSET,maybe", []),
    ).toThrow("csv_active:");
  });
});
