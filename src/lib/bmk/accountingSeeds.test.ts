import { describe, expect, it } from "vitest";
import {
  COA_TEMPLATE,
  NumberingAllocator,
  TEMPLATE_ROLES,
  customerReceiptLines,
  formatDocumentNumber,
  goodsReceiptLines,
  isBalanced,
  journalTransition,
  missingControlDimensions,
  parseDocumentNumber,
  purchaseInvoiceLines,
  resolveAccount,
  salesInvoiceLines,
  validateCoa,
  type CompanyAccount,
  type SeedAccount,
} from "./accountingSeeds";

const chart: CompanyAccount[] = COA_TEMPLATE.map((a) => ({
  id: `id-${a.code}`,
  code: a.code,
  companyId: "company-a",
  postable: a.postable,
  active: true,
  ...(a.control ? { control: a.control } : {}),
}));

describe("COA template (#300)", () => {
  it("is structurally sound: unique codes, parents exist, leaf-only posting", () => {
    expect(validateCoa(COA_TEMPLATE)).toEqual([]);
    for (const account of COA_TEMPLATE) {
      const hasChildren = COA_TEMPLATE.some((a) => a.parentCode === account.code);
      if (hasChildren) expect(account.postable).toBe(false);
    }
  });

  it("every template role points at a postable template account", () => {
    for (const code of Object.values(TEMPLATE_ROLES)) {
      const account = COA_TEMPLATE.find((a) => a.code === code);
      expect(account?.postable).toBe(true);
    }
  });

  it("detects duplicate, missing parent, postable parent, type mismatch, cycle", () => {
    const bad: SeedAccount[] = [
      { code: "1", en: "A", ar: "أ", type: "Asset", parentCode: null, postable: true },
      { code: "1", en: "A2", ar: "أ", type: "Asset", parentCode: null, postable: false },
      { code: "2", en: "B", ar: "ب", type: "Liability", parentCode: "1", postable: true },
      { code: "3", en: "C", ar: "ج", type: "Asset", parentCode: "404", postable: true },
      { code: "4", en: "D", ar: "د", type: "Asset", parentCode: "5", postable: false },
      { code: "5", en: "E", ar: "هـ", type: "Asset", parentCode: "4", postable: false },
    ];
    const kinds = validateCoa(bad).map((i) => i.kind);
    expect(kinds).toContain("duplicate_code");
    expect(kinds).toContain("postable_with_children");
    expect(kinds).toContain("type_mismatch_parent");
    expect(kinds).toContain("missing_parent");
    expect(kinds).toContain("cycle");
  });
});

describe("account determination precedence", () => {
  const base = { companyId: "company-a", role: "trade_receivables" as const, chart };

  it("explicit beats partner/item/tax beats company table beats template", () => {
    const explicit = resolveAccount({
      ...base,
      explicitAccountId: "id-111200",
      partnerItemTaxAccountId: "id-111100",
      companyTable: { trade_receivables: "id-113100" },
    });
    expect(explicit).toMatchObject({ ok: true, code: "111200", source: "explicit" });

    const partner = resolveAccount({
      ...base,
      partnerItemTaxAccountId: "id-111100",
      companyTable: { trade_receivables: "id-113100" },
    });
    expect(partner).toMatchObject({ ok: true, code: "111100", source: "partner_item_tax" });

    const table = resolveAccount({ ...base, companyTable: { trade_receivables: "id-113100" } });
    expect(table).toMatchObject({ ok: true, code: "113100", source: "company_table" });

    const template = resolveAccount(base);
    expect(template).toMatchObject({ ok: true, code: "112100", source: "template" });
  });

  it("fails closed on invalid explicit choice instead of falling through", () => {
    const parent = resolveAccount({ ...base, explicitAccountId: "id-110000" });
    expect(parent.ok).toBe(false);

    const foreign = resolveAccount({
      ...base,
      chart: [...chart, { ...chart[0]!, id: "foreign", companyId: "company-b", postable: true }],
      explicitAccountId: "foreign",
    });
    expect(foreign.ok).toBe(false);

    const inactive = resolveAccount({
      ...base,
      chart: chart.map((a) => (a.code === "112100" ? { ...a, active: false } : a)),
    });
    expect(inactive.ok).toBe(false);

    const unseeded = resolveAccount({ ...base, chart: chart.filter((a) => a.code !== "112100") });
    expect(unseeded.ok).toBe(false);
  });
});

describe("balanced journal builders (minor units)", () => {
  it("sales invoice: Dr AR 115000 = Cr revenue 100000 + VAT output 15000", () => {
    const lines = salesInvoiceLines({ customerId: "cust-1", netMinor: 100000, vatMinor: 15000 });
    expect(isBalanced(lines)).toBe(true);
    expect(lines.find((l) => l.role === "vat_output")?.creditMinor).toBe(15000);
    expect(missingControlDimensions(lines)).toEqual([]);
  });

  it("purchase invoice: Dr 200000 + VAT input 30000 = Cr AP 230000", () => {
    const lines = purchaseInvoiceLines({
      supplierId: "sup-1",
      netMinor: 200000,
      vatMinor: 30000,
      debitRole: "operating_expenses",
    });
    expect(isBalanced(lines)).toBe(true);
    expect(lines.find((l) => l.role === "vat_input")?.debitMinor).toBe(30000);
    expect(missingControlDimensions(lines)).toEqual([]);
  });

  it("goods receipt and customer receipt balance with dimensions", () => {
    expect(isBalanced(goodsReceiptLines({ itemId: "item-1", amountMinor: 5000 }))).toBe(true);
    const receipt = customerReceiptLines({ customerId: "cust-1", amountMinor: 115000 });
    expect(isBalanced(receipt)).toBe(true);
    expect(missingControlDimensions(receipt)).toEqual([]);
  });

  it("rejects float/negative amounts and inventory without item dimension", () => {
    expect(() => salesInvoiceLines({ customerId: "c", netMinor: 10.5, vatMinor: 0 })).toThrow();
    expect(() => customerReceiptLines({ customerId: "c", amountMinor: -1 })).toThrow();
    expect(() =>
      purchaseInvoiceLines({
        supplierId: "s",
        netMinor: 100,
        vatMinor: 0,
        debitRole: "inventory",
      }),
    ).toThrow();
  });

  it("isBalanced rejects single-sided violations and unbalanced sets", () => {
    expect(
      isBalanced([
        { role: "bank_operating", debitMinor: 100, creditMinor: 100 },
        { role: "sales_revenue", debitMinor: 0, creditMinor: 100 },
      ]),
    ).toBe(false);
    expect(
      isBalanced([
        { role: "bank_operating", debitMinor: 100, creditMinor: 0 },
        { role: "sales_revenue", debitMinor: 0, creditMinor: 99 },
      ]),
    ).toBe(false);
  });
});

describe("numbering series", () => {
  const key = {
    tenantId: "t1",
    companyId: "c1",
    documentType: "JE",
    fiscalYear: 2026,
  };

  it("formats and parses {TYPE}-{YYYY}-{seq:06}", () => {
    expect(formatDocumentNumber("JE", 2026, 1)).toBe("JE-2026-000001");
    expect(formatDocumentNumber("INV", 2026, 1234567)).toBe("INV-2026-1234567");
    expect(parseDocumentNumber("JE-2026-000001")).toEqual({
      documentType: "JE",
      fiscalYear: 2026,
      seq: 1,
    });
    expect(parseDocumentNumber("JE-2026-000000")).toBeNull();
    expect(parseDocumentNumber("draft")).toBeNull();
    expect(() => formatDocumentNumber("je", 2026, 1)).toThrow();
    expect(() => formatDocumentNumber("JE", 2026, 0)).toThrow();
  });

  it("allocates 20 distinct numbers, never reuses, drafts consume nothing", () => {
    const allocator = new NumberingAllocator();
    expect(allocator.provisionalDraftLabel(key)).toContain("DRAFT");
    const numbers = Array.from({ length: 20 }, () => allocator.allocate(key));
    expect(new Set(numbers).size).toBe(20);
    expect(numbers[0]).toBe("JE-2026-000001");
    expect(numbers[19]).toBe("JE-2026-000020");
    // A cancelled/reversed number stays allocated; next is 21, never a reuse.
    expect(allocator.wasAllocated(key, "JE-2026-000001")).toBe(true);
    expect(allocator.allocate(key)).toBe("JE-2026-000021");
    // Different series (branch / year / type) start independently.
    expect(allocator.allocate({ ...key, branchId: "b1" })).toBe("JE-2026-000001");
    expect(allocator.allocate({ ...key, fiscalYear: 2027 })).toBe("JE-2027-000001");
    expect(allocator.allocate({ ...key, documentType: "INV" })).toBe("INV-2026-000001");
  });
});

describe("approval workflow SoD", () => {
  const actors = { makerId: "maker", checkerId: "checker", posterId: "poster" };

  it("happy path DRAFT -> SUBMITTED -> APPROVED -> POSTED -> reversal draft", () => {
    expect(journalTransition("DRAFT", "submit", "maker", actors)).toEqual({
      ok: true,
      next: "SUBMITTED",
    });
    expect(journalTransition("SUBMITTED", "approve", "checker", actors)).toEqual({
      ok: true,
      next: "APPROVED",
    });
    expect(journalTransition("APPROVED", "post", "poster", actors)).toEqual({
      ok: true,
      next: "POSTED",
    });
    expect(journalTransition("POSTED", "reverse", "maker", actors)).toEqual({
      ok: true,
      next: "REVERSAL_DRAFT",
    });
  });

  it("denies maker=checker, checker=poster, maker=poster", () => {
    expect(journalTransition("SUBMITTED", "approve", "maker", actors).ok).toBe(false);
    expect(journalTransition("APPROVED", "post", "checker", actors).ok).toBe(false);
    expect(journalTransition("APPROVED", "post", "maker", actors).ok).toBe(false);
  });

  it("denies post before approve, edit posted, reverse unposted", () => {
    expect(journalTransition("SUBMITTED", "post", "poster", actors).ok).toBe(false);
    expect(journalTransition("POSTED", "edit", "maker", actors).ok).toBe(false);
    expect(journalTransition("DRAFT", "reverse", "maker", actors).ok).toBe(false);
    expect(journalTransition("APPROVED", "approve", "checker", actors).ok).toBe(false);
  });

  it("reject requires a reason and a non-maker checker", () => {
    expect(journalTransition("SUBMITTED", "reject", "checker", actors).ok).toBe(false);
    expect(
      journalTransition("SUBMITTED", "reject", "checker", actors, { rejectReason: "  " }).ok,
    ).toBe(false);
    expect(
      journalTransition("SUBMITTED", "reject", "checker", actors, {
        rejectReason: "missing attachment",
      }),
    ).toEqual({ ok: true, next: "REJECTED" });
    expect(
      journalTransition("SUBMITTED", "reject", "maker", actors, { rejectReason: "x" }).ok,
    ).toBe(false);
  });
});
