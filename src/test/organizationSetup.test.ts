import { describe, expect, it } from "vitest";
import {
  defaultCompanyCurrency,
  validateCompanySetupInput,
  type CompanySetupInput,
} from "@/lib/bmk/organizationSetup";
import { planChartCsvImport, CHART_CSV_TEMPLATE } from "@/lib/bmk/chartImport";
import {
  buildTrialSignupPayload,
  canContinueTrialSignup,
  createTrialSignupSuffix,
  defaultTrialSignupCurrency,
  hasActiveTrialSignupLocation,
  hasTrialSignupName,
  localizedTrialModuleName,
  parseTrialSignupReferenceLists,
} from "@/lib/bmk/trialSignup";
import {
  PublicSignupGateError,
  requestPublicAccountSignup,
  requestWorkspaceAfterInviteClaim,
  requestWorkspaceSignup,
} from "@/lib/bmk/sessionBootstrap";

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

describe("company currency defaults", () => {
  const countries = [
    { code: "AE", default_currency: "AED" },
    { code: "US", default_currency: "USD" },
    { code: "XX", default_currency: "XXX" },
  ];
  const currencies = [{ code: "AED" }, { code: "USD" }];

  it("uses the selected country's default only when that currency is active", () => {
    expect(defaultCompanyCurrency("ae", countries, currencies)).toBe("AED");
    expect(defaultCompanyCurrency("US", countries, currencies)).toBe("USD");
    expect(defaultCompanyCurrency("XX", countries, currencies)).toBe("");
    expect(defaultCompanyCurrency("ZZ", countries, currencies)).toBe("");
  });
});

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

describe("safe onboarding bootstrap", () => {
  it("uses the server-governed trial signup and resolves its company scope", async () => {
    const calls: Array<{ path: string; body: unknown }> = [];
    const request = async (path: string, body: unknown) => {
      calls.push({ path, body });
      return path.endsWith("bmk_signup_group")
        ? "11111111-1111-4111-8111-111111111111"
        : { scopes: ["created company"] };
    };
    const result = await requestWorkspaceSignup(request, "token", {
      name: "Acme",
      currency: "aed",
      suffix: "A1B2C",
      modules: ["gl"],
    });
    expect(result).toEqual({
      tenantId: "11111111-1111-4111-8111-111111111111",
      workspace: { scopes: ["created company"] },
    });
    expect(calls).toEqual([
      {
        path: "/rest/v1/rpc/bmk_signup_group",
        body: {
          p_tenant_code: "T-A1B2C",
          p_tenant_name: "Acme",
          p_group_code: "G-A1B2C",
          p_group_name: "Acme",
          p_name_ar: null,
          p_name_en: "Acme",
          p_country: null,
          p_currency: "AED",
          p_email: null,
          p_phone: null,
          p_trial_days: 90,
          p_modules: ["gl"],
        },
      },
      { path: "/rest/v1/rpc/bmk_session", body: {} },
    ]);
    expect(calls.map((call) => call.path)).not.toContain("/rest/v1/rpc/bmk_provision_company");
  });

  it("rejects an empty system selection before any RPC call", async () => {
    const calls: string[] = [];
    const request = async (path: string) => {
      calls.push(path);
      return "11111111-1111-4111-8111-111111111111";
    };
    await expect(
      requestWorkspaceSignup(request, "token", {
        name: "Acme",
        currency: "AED",
        suffix: "A1B2C",
        modules: [],
      }),
    ).rejects.toThrow("Invalid workspace signup input");
    expect(calls).toEqual([]);
  });

  it("rejects malformed signup input before any RPC call", async () => {
    const request = async () => {
      throw new Error("The RPC must not be called");
    };
    await expect(
      requestWorkspaceSignup(request, "token", {
        name: "Acme",
        currency: "USDX",
        suffix: "A1B2C",
        modules: ["gl"],
      }),
    ).rejects.toThrow("Invalid workspace signup input");
  });

  it("does not resolve a workspace if signup returns a malformed tenant id", async () => {
    const calls: string[] = [];
    const request = async (path: string) => {
      calls.push(path);
      return "not-a-tenant-id";
    };
    await expect(
      requestWorkspaceSignup(request, "token", {
        name: "Acme",
        currency: "AED",
        suffix: "A1B2C",
        modules: ["gl"],
      }),
    ).rejects.toThrow("The server did not return a tenant identifier");
    expect(calls).toEqual(["/rest/v1/rpc/bmk_signup_group"]);
  });
});

describe("public account signup gate", () => {
  it("checks the server switch before sending credentials to managed auth", async () => {
    const calls: Array<{ path: string; body: unknown }> = [];
    const request = async (path: string, body: unknown) => {
      calls.push({ path, body });
      return path.endsWith("bmk_public_signup_enabled") ? true : { confirmation_sent: true };
    };
    await expect(
      requestPublicAccountSignup(request, {
        email: "  owner@example.com ",
        password: "correct horse battery staple",
        redirectUri: "https://nexus.example/app?from=signup",
      }),
    ).resolves.toEqual({ confirmation_sent: true });
    expect(calls).toEqual([
      { path: "/rest/v1/rpc/bmk_public_signup_enabled", body: {} },
      {
        path: "/auth/v1/signup?redirect_to=https%3A%2F%2Fnexus.example%2Fapp%3Ffrom%3Dsignup",
        body: { email: "owner@example.com", password: "correct horse battery staple" },
      },
    ]);
  });

  it("does not create an auth account when public signup is disabled", async () => {
    const calls: string[] = [];
    const request = async (path: string) => {
      calls.push(path);
      return false;
    };
    await expect(
      requestPublicAccountSignup(request, {
        email: "owner@example.com",
        password: "password123",
        redirectUri: "https://nexus.example",
      }),
    ).rejects.toMatchObject({ reason: "disabled" });
    expect(calls).toEqual(["/rest/v1/rpc/bmk_public_signup_enabled"]);
  });

  it("fails closed if the signup policy cannot be verified", async () => {
    const calls: string[] = [];
    const request = async (path: string) => {
      calls.push(path);
      if (path.endsWith("bmk_public_signup_enabled")) throw new Error("network unavailable");
      return null;
    };
    await expect(
      requestPublicAccountSignup(request, {
        email: "owner@example.com",
        password: "password123",
        redirectUri: "https://nexus.example",
      }),
    ).rejects.toMatchObject({ reason: "unavailable" });
    expect(calls).toEqual(["/rest/v1/rpc/bmk_public_signup_enabled"]);
  });
});

describe("guided trial setup", () => {
  it("generates a five-character alphanumeric setup code from browser cryptographic randomness", () => {
    expect(createTrialSignupSuffix()).toMatch(/^[A-Z0-9]{5}$/);
  });

  it("requires a localized group name and at least one explicit system selection", () => {
    expect(hasTrialSignupName("  ", " مجموعة النور ")).toBe(true);
    expect(hasTrialSignupName("  ", "  ")).toBe(false);
    expect(canContinueTrialSignup(["gl", "ap"], { gl: false, ap: false })).toBe(false);
    expect(canContinueTrialSignup(["gl", "ap"], { gl: true, ap: false })).toBe(true);
    expect(canContinueTrialSignup([], {})).toBe(false);
  });

  it("requires active country and currency and ignores a stale country default", () => {
    const countries = [{ code: "AE", default_currency: "AED" }];
    expect(defaultTrialSignupCurrency("AE", countries, ["AED"])).toBe("AED");
    expect(defaultTrialSignupCurrency("AE", countries, ["USD"])).toBe("");
    expect(defaultTrialSignupCurrency("XX", countries, ["AED"])).toBe("");
    expect(hasActiveTrialSignupLocation("", "AED", ["AE"], ["AED"])).toBe(false);
    expect(hasActiveTrialSignupLocation("AE", "", ["AE"], ["AED"])).toBe(false);
    expect(hasActiveTrialSignupLocation("AE", "AED", ["AE"], ["AED"])).toBe(true);
    expect(hasActiveTrialSignupLocation("AE", "USD", ["AE"], ["AED"])).toBe(false);
  });

  it("does not encode an empty system selection as all modules", () => {
    expect(() =>
      buildTrialSignupPayload(
        {
          nameEn: "ACME",
          nameAr: "",
          country: "AE",
          currency: "AED",
          email: "admin@example.com",
          phone: "",
        },
        "A1B2C",
        [],
      ),
    ).toThrow("Select at least one system");
  });

  it("builds the existing server signup contract from reviewed setup choices", () => {
    expect(
      buildTrialSignupPayload(
        {
          nameEn: " ACME Holding ",
          nameAr: " مجموعة أكمي ",
          country: "AE",
          currency: "AED",
          email: " admin@example.com ",
          phone: " +971 50 123 4567 ",
        },
        "A1B2C",
        ["gl", "ap"],
      ),
    ).toEqual({
      p_tenant_code: "T-A1B2C",
      p_tenant_name: "ACME Holding",
      p_group_code: "G-A1B2C",
      p_group_name: "ACME Holding",
      p_name_ar: "مجموعة أكمي",
      p_name_en: "ACME Holding",
      p_country: "AE",
      p_currency: "AED",
      p_email: "admin@example.com",
      p_phone: "+971 50 123 4567",
      p_trial_days: 90,
      p_modules: ["gl", "ap"],
    });
  });
});

describe("trial signup reference catalog", () => {
  const catalog = {
    countries: [
      {
        code: "AE",
        name_en: "United Arab Emirates",
        name_ar: "الإمارات",
        default_currency: "AED",
      },
    ],
    currencies: [{ code: "AED", decimals: 2, name_en: "UAE dirham", name_ar: "درهم إماراتي" }],
    modules: [{ code: "gl", name: "General Ledger", category: "Financial" }],
  };

  it("validates the server catalog shape and rejects malformed or duplicate modules", () => {
    expect(parseTrialSignupReferenceLists(catalog).modules).toEqual([
      { code: "gl", name: "General Ledger" },
    ]);
    expect(() =>
      parseTrialSignupReferenceLists({
        ...catalog,
        modules: [{ code: "not a code", name: "Invalid" }],
      }),
    ).toThrow();
    expect(() =>
      parseTrialSignupReferenceLists({
        ...catalog,
        modules: [
          { code: "gl", name: "General Ledger" },
          { code: "gl", name: "Duplicate" },
        ],
      }),
    ).toThrow();
  });

  it("shows bilingual names for every active trial module and preserves English names", () => {
    const activeCodes = [
      "gl",
      "ar",
      "ap",
      "treasury",
      "fixed_assets",
      "tax",
      "consolidation",
      "inventory",
      "procurement",
      "sales",
      "crm",
      "pos",
      "manufacturing",
      "projects",
      "hr_payroll",
      "education",
    ];
    for (const code of activeCodes) {
      expect(localizedTrialModuleName(code, code, true), code).not.toBe(code);
    }
    expect(localizedTrialModuleName("gl", "General Ledger", false)).toBe("General Ledger");
    expect(localizedTrialModuleName("future_module", "Future Module", true)).toBe("Future Module");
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

  it("continues import depth from an existing multi-level parent", () => {
    const csv = [
      "code,name,parent_code,category,active",
      "5000,New account,4000,ASSET,true",
      "5100,Child account,5000,ASSET,true",
    ].join("\n");
    const plan = planChartCsvImport(csv, [{ code: "4000", category: "ASSET", depth: 4 }]);
    expect(plan.map(({ code, depth }) => [code, depth])).toEqual([
      ["5000", 5],
      ["5100", 6],
    ]);
  });

  it("fails closed when an existing parent depth is invalid", () => {
    expect(() =>
      planChartCsvImport(
        "code,name,parent_code,category,active\n5000,New account,4000,ASSET,true",
        [{ code: "4000", category: "ASSET", depth: 0 }],
      ),
    ).toThrow("csv_parent_depth:2");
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
