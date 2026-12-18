/**
 * Executable accounting seeds (#300): COA template, account determination,
 * numbering series and approval-workflow SoD.
 *
 * Normative source: docs/contracts/accounting-seeds/COA_SEEDS_AR_EN.md
 * (review_candidate, PROPOSED template). This module makes that contract
 * executable and testable; it does NOT seed any live company, apply DDL, or
 * replace the server authority (bmk_seed_accounts / UECOA candidate path,
 * posting RPCs, RLS). Live seeding still needs owner approval.
 *
 * Money is integer minor units (cents) everywhere; no float arithmetic.
 * Every resolver fails closed: an unknown, inactive, non-postable or
 * foreign-company account is an error, never a guessed suspense posting.
 */

export type AccountType = "Asset" | "Liability" | "Equity" | "Income" | "Expense";
export type ControlDimension = "customer" | "supplier" | "item";

export type SeedAccount = {
  code: string;
  en: string;
  ar: string;
  type: AccountType;
  /** Parent code, null for roots. Parents are never postable (FIN-001). */
  parentCode: string | null;
  postable: boolean;
  /** Control accounts require this subledger dimension on every line. */
  control?: ControlDimension;
};

/** Proposed template from COA_SEEDS_AR_EN.md §1. Codes are not live rows. */
export const COA_TEMPLATE: readonly SeedAccount[] = [
  { code: "100000", en: "Assets", ar: "الأصول", type: "Asset", parentCode: null, postable: false },
  {
    code: "110000",
    en: "Current assets",
    ar: "أصول متداولة",
    type: "Asset",
    parentCode: "100000",
    postable: false,
  },
  {
    code: "111000",
    en: "Cash & banks",
    ar: "النقدية والبنوك",
    type: "Asset",
    parentCode: "110000",
    postable: false,
  },
  {
    code: "111100",
    en: "Cash on hand",
    ar: "النقدية بالصندوق",
    type: "Asset",
    parentCode: "111000",
    postable: true,
  },
  {
    code: "111200",
    en: "Bank — operating",
    ar: "البنك — تشغيلي",
    type: "Asset",
    parentCode: "111000",
    postable: true,
  },
  {
    code: "112100",
    en: "Trade receivables",
    ar: "الذمم المدينة التجارية",
    type: "Asset",
    parentCode: "110000",
    postable: true,
    control: "customer",
  },
  {
    code: "113100",
    en: "Inventory",
    ar: "المخزون",
    type: "Asset",
    parentCode: "110000",
    postable: true,
    control: "item",
  },
  {
    code: "114100",
    en: "VAT input recoverable",
    ar: "ضريبة مدخلات قابلة للاسترداد",
    type: "Asset",
    parentCode: "110000",
    postable: true,
  },
  {
    code: "200000",
    en: "Liabilities",
    ar: "الخصوم",
    type: "Liability",
    parentCode: null,
    postable: false,
  },
  {
    code: "211100",
    en: "Trade payables",
    ar: "الذمم الدائنة التجارية",
    type: "Liability",
    parentCode: "200000",
    postable: true,
    control: "supplier",
  },
  {
    code: "212100",
    en: "GR/IR clearing",
    ar: "وسيط استلام/فاتورة",
    type: "Liability",
    parentCode: "200000",
    postable: true,
  },
  {
    code: "213100",
    en: "VAT output payable",
    ar: "ضريبة مخرجات مستحقة",
    type: "Liability",
    parentCode: "200000",
    postable: true,
  },
  {
    code: "300000",
    en: "Equity",
    ar: "حقوق الملكية",
    type: "Equity",
    parentCode: null,
    postable: false,
  },
  {
    code: "311100",
    en: "Share capital",
    ar: "رأس المال",
    type: "Equity",
    parentCode: "300000",
    postable: true,
  },
  {
    code: "312100",
    en: "Retained earnings",
    ar: "الأرباح المحتجزة",
    type: "Equity",
    parentCode: "300000",
    postable: true,
  },
  {
    code: "400000",
    en: "Revenue",
    ar: "الإيرادات",
    type: "Income",
    parentCode: null,
    postable: false,
  },
  {
    code: "411100",
    en: "Sales revenue",
    ar: "إيرادات المبيعات",
    type: "Income",
    parentCode: "400000",
    postable: true,
  },
  {
    code: "500000",
    en: "Expenses",
    ar: "المصروفات",
    type: "Expense",
    parentCode: null,
    postable: false,
  },
  {
    code: "511100",
    en: "Cost of goods sold",
    ar: "تكلفة البضاعة المباعة",
    type: "Expense",
    parentCode: "500000",
    postable: true,
  },
  {
    code: "512100",
    en: "Operating expenses",
    ar: "مصروفات تشغيلية",
    type: "Expense",
    parentCode: "500000",
    postable: true,
  },
];

/** Template role -> default account code (determination precedence step 4). */
export const TEMPLATE_ROLES = {
  cash_on_hand: "111100",
  bank_operating: "111200",
  trade_receivables: "112100",
  inventory: "113100",
  vat_input: "114100",
  trade_payables: "211100",
  gr_ir_clearing: "212100",
  vat_output: "213100",
  share_capital: "311100",
  retained_earnings: "312100",
  sales_revenue: "411100",
  cost_of_goods_sold: "511100",
  operating_expenses: "512100",
} as const;

export type TemplateRole = keyof typeof TEMPLATE_ROLES;

export type CoaIssue =
  | { kind: "duplicate_code"; code: string }
  | { kind: "missing_parent"; code: string; parentCode: string }
  | { kind: "parent_postable"; code: string }
  | { kind: "postable_with_children"; code: string }
  | { kind: "type_mismatch_parent"; code: string }
  | { kind: "cycle"; code: string };

/** Structural validation of any COA seed set; empty result means sound. */
export function validateCoa(accounts: readonly SeedAccount[]): CoaIssue[] {
  const issues: CoaIssue[] = [];
  const byCode = new Map<string, SeedAccount>();
  for (const account of accounts) {
    if (byCode.has(account.code)) issues.push({ kind: "duplicate_code", code: account.code });
    byCode.set(account.code, account);
  }
  const childCount = new Map<string, number>();
  for (const account of accounts) {
    if (account.parentCode !== null) {
      childCount.set(account.parentCode, (childCount.get(account.parentCode) ?? 0) + 1);
    }
  }
  for (const account of accounts) {
    if (account.parentCode !== null) {
      const parent = byCode.get(account.parentCode);
      if (!parent) {
        issues.push({ kind: "missing_parent", code: account.code, parentCode: account.parentCode });
      } else if (parent.type !== account.type) {
        issues.push({ kind: "type_mismatch_parent", code: account.code });
      }
    }
    if ((childCount.get(account.code) ?? 0) > 0 && account.postable) {
      issues.push({ kind: "postable_with_children", code: account.code });
    }
    // Walk ancestors once; a repeated code means the tree has a cycle.
    const seen = new Set<string>([account.code]);
    let cursor = account.parentCode;
    while (cursor !== null) {
      if (seen.has(cursor)) {
        issues.push({ kind: "cycle", code: account.code });
        break;
      }
      seen.add(cursor);
      cursor = byCode.get(cursor)?.parentCode ?? null;
    }
  }
  return issues;
}

// --- Account determination (COA_SEEDS_AR_EN.md §2) --------------------------

export type CompanyAccount = {
  id: string;
  code: string;
  companyId: string;
  postable: boolean;
  active: boolean;
  control?: ControlDimension;
};

export type DeterminationSource = "explicit" | "partner_item_tax" | "company_table" | "template";

export type Determination =
  | { ok: true; accountId: string; code: string; source: DeterminationSource }
  | { ok: false; reason: string };

export type DeterminationInput = {
  companyId: string;
  role: TemplateRole;
  /** Step 1: account explicitly chosen on the source document line. */
  explicitAccountId?: string;
  /** Step 2: partner/item/tax-code determination account. */
  partnerItemTaxAccountId?: string;
  /** Step 3: company determination table, role -> account id. */
  companyTable?: Readonly<Partial<Record<TemplateRole, string>>>;
  /** The company's chart; every candidate is validated against it. */
  chart: readonly CompanyAccount[];
};

function validateCandidate(
  chart: readonly CompanyAccount[],
  companyId: string,
  accountId: string,
): { account: CompanyAccount } | { reason: string } {
  const account = chart.find((a) => a.id === accountId);
  if (!account) return { reason: `account ${accountId} not in company chart` };
  if (account.companyId !== companyId) {
    return { reason: `account ${account.code} is foreign-company` };
  }
  if (!account.active) return { reason: `account ${account.code} is inactive` };
  if (!account.postable) return { reason: `account ${account.code} is not postable (parent)` };
  return { account };
}

/**
 * Deterministic precedence: explicit > partner/item/tax > company table >
 * template default. A present-but-invalid higher step fails closed instead
 * of silently falling through to a lower step, so a broken explicit choice
 * can never post somewhere the user did not intend.
 */
export function resolveAccount(input: DeterminationInput): Determination {
  const steps: { source: DeterminationSource; accountId: string | undefined }[] = [
    { source: "explicit", accountId: input.explicitAccountId },
    { source: "partner_item_tax", accountId: input.partnerItemTaxAccountId },
    { source: "company_table", accountId: input.companyTable?.[input.role] },
  ];
  for (const step of steps) {
    if (step.accountId === undefined) continue;
    const checked = validateCandidate(input.chart, input.companyId, step.accountId);
    if ("reason" in checked) return { ok: false, reason: `${step.source}: ${checked.reason}` };
    return {
      ok: true,
      accountId: checked.account.id,
      code: checked.account.code,
      source: step.source,
    };
  }
  const templateCode = TEMPLATE_ROLES[input.role];
  const templateAccount = input.chart.find(
    (a) => a.code === templateCode && a.companyId === input.companyId,
  );
  if (!templateAccount) {
    return {
      ok: false,
      reason: `template: no seeded account ${templateCode} for role ${input.role}`,
    };
  }
  const checked = validateCandidate(input.chart, input.companyId, templateAccount.id);
  if ("reason" in checked) return { ok: false, reason: `template: ${checked.reason}` };
  return {
    ok: true,
    accountId: checked.account.id,
    code: checked.account.code,
    source: "template",
  };
}

// --- Balanced journal builders (integer minor units) ------------------------

export type SeedJournalLine = {
  role: TemplateRole;
  debitMinor: number;
  creditMinor: number;
  dimension?: { kind: ControlDimension; id: string };
};

function line(
  role: TemplateRole,
  debitMinor: number,
  creditMinor: number,
  dimension?: SeedJournalLine["dimension"],
): SeedJournalLine {
  return dimension
    ? { role, debitMinor, creditMinor, dimension }
    : { role, debitMinor, creditMinor };
}

function requirePositiveMinor(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer minor amount`);
  }
}

function requireNonNegativeMinor(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer minor amount`);
  }
}

/** Balanced iff >=2 lines, each single-sided, total debit == total credit > 0. */
export function isBalanced(lines: readonly SeedJournalLine[]): boolean {
  if (lines.length < 2) return false;
  let debit = 0;
  let credit = 0;
  for (const l of lines) {
    if (!Number.isSafeInteger(l.debitMinor) || !Number.isSafeInteger(l.creditMinor)) return false;
    if (l.debitMinor < 0 || l.creditMinor < 0) return false;
    if (l.debitMinor > 0 === l.creditMinor > 0) return false;
    debit += l.debitMinor;
    credit += l.creditMinor;
  }
  return debit > 0 && debit === credit;
}

/** Sales invoice: Dr AR (net+VAT) / Cr Revenue net, Cr VAT output. */
export function salesInvoiceLines(input: {
  customerId: string;
  netMinor: number;
  vatMinor: number;
}): SeedJournalLine[] {
  requirePositiveMinor("netMinor", input.netMinor);
  requireNonNegativeMinor("vatMinor", input.vatMinor);
  const lines = [
    line("trade_receivables", input.netMinor + input.vatMinor, 0, {
      kind: "customer",
      id: input.customerId,
    }),
    line("sales_revenue", 0, input.netMinor),
  ];
  if (input.vatMinor > 0) lines.push(line("vat_output", 0, input.vatMinor));
  return lines;
}

/** Purchase invoice: Dr expense/inventory net, Dr VAT input / Cr AP (net+VAT). */
export function purchaseInvoiceLines(input: {
  supplierId: string;
  netMinor: number;
  vatMinor: number;
  debitRole: "inventory" | "operating_expenses";
  itemId?: string;
}): SeedJournalLine[] {
  requirePositiveMinor("netMinor", input.netMinor);
  requireNonNegativeMinor("vatMinor", input.vatMinor);
  if (input.debitRole === "inventory" && !input.itemId) {
    throw new Error("inventory purchase requires the item dimension");
  }
  const lines = [
    line(
      input.debitRole,
      input.netMinor,
      0,
      input.debitRole === "inventory" && input.itemId
        ? { kind: "item", id: input.itemId }
        : undefined,
    ),
  ];
  if (input.vatMinor > 0) lines.push(line("vat_input", input.vatMinor, 0));
  lines.push(
    line("trade_payables", 0, input.netMinor + input.vatMinor, {
      kind: "supplier",
      id: input.supplierId,
    }),
  );
  return lines;
}

/** Goods receipt: Dr Inventory (item dimension) / Cr GR/IR clearing. */
export function goodsReceiptLines(input: {
  itemId: string;
  amountMinor: number;
}): SeedJournalLine[] {
  requirePositiveMinor("amountMinor", input.amountMinor);
  return [
    line("inventory", input.amountMinor, 0, { kind: "item", id: input.itemId }),
    line("gr_ir_clearing", 0, input.amountMinor),
  ];
}

/** Customer receipt: Dr Bank / Cr AR (customer dimension). */
export function customerReceiptLines(input: {
  customerId: string;
  amountMinor: number;
}): SeedJournalLine[] {
  requirePositiveMinor("amountMinor", input.amountMinor);
  return [
    line("bank_operating", input.amountMinor, 0),
    line("trade_receivables", 0, input.amountMinor, { kind: "customer", id: input.customerId }),
  ];
}

/**
 * Control-account guard: every line whose template account is a control
 * account must carry the matching subledger dimension.
 */
export function missingControlDimensions(lines: readonly SeedJournalLine[]): TemplateRole[] {
  const controlByRole = new Map<string, ControlDimension>();
  for (const account of COA_TEMPLATE) {
    if (account.control) controlByRole.set(account.code, account.control);
  }
  const missing: TemplateRole[] = [];
  for (const l of lines) {
    const required = controlByRole.get(TEMPLATE_ROLES[l.role]);
    if (required && l.dimension?.kind !== required) missing.push(l.role);
  }
  return missing;
}

// --- Numbering series (COA_SEEDS_AR_EN.md §3) -------------------------------

export type NumberingKey = {
  tenantId: string;
  companyId: string;
  branchId?: string;
  documentType: string;
  fiscalYear: number;
};

export function numberingSeriesKey(key: NumberingKey): string {
  return [key.tenantId, key.companyId, key.branchId ?? "-", key.documentType, key.fiscalYear].join(
    "|",
  );
}

/** `{TYPE}-{YYYY}-{seq:06}` e.g. JE-2026-000001. Sequence starts at 1. */
export function formatDocumentNumber(
  documentType: string,
  fiscalYear: number,
  seq: number,
): string {
  if (!/^[A-Z][A-Z0-9]{0,9}$/.test(documentType)) throw new Error("invalid document type");
  if (!Number.isSafeInteger(fiscalYear) || fiscalYear < 2000 || fiscalYear > 9999) {
    throw new Error("invalid fiscal year");
  }
  if (!Number.isSafeInteger(seq) || seq < 1) throw new Error("sequence starts at 1");
  return `${documentType}-${fiscalYear}-${String(seq).padStart(6, "0")}`;
}

export function parseDocumentNumber(
  value: string,
): { documentType: string; fiscalYear: number; seq: number } | null {
  const match = /^([A-Z][A-Z0-9]{0,9})-(\d{4})-(\d{6,})$/.exec(value);
  if (!match) return null;
  const seq = Number(match[3]);
  if (!Number.isSafeInteger(seq) || seq < 1) return null;
  return { documentType: match[1] as string, fiscalYear: Number(match[2]), seq };
}

/**
 * In-memory model of the atomic allocator contract: allocation happens at
 * posting/issuance, a cancelled/reversed number is never reused, and draft
 * numbers are provisional (not allocated). The server sequence remains the
 * authority; this pins the semantics the RPC must preserve.
 */
export class NumberingAllocator {
  private readonly nextBySeries = new Map<string, number>();
  private readonly allocated = new Set<string>();

  allocate(key: NumberingKey): string {
    const series = numberingSeriesKey(key);
    const seq = this.nextBySeries.get(series) ?? 1;
    this.nextBySeries.set(series, seq + 1);
    const number = formatDocumentNumber(key.documentType, key.fiscalYear, seq);
    this.allocated.add(`${series}|${number}`);
    return number;
  }

  /** Provisional draft label; consumes nothing and is marked as draft. */
  provisionalDraftLabel(key: NumberingKey): string {
    return `DRAFT-${key.documentType}-${key.fiscalYear}`;
  }

  wasAllocated(key: NumberingKey, number: string): boolean {
    return this.allocated.has(`${numberingSeriesKey(key)}|${number}`);
  }
}

// --- Approval workflow & SoD (COA_SEEDS_AR_EN.md §4) ------------------------

export type JournalState = "DRAFT" | "SUBMITTED" | "APPROVED" | "POSTED" | "REJECTED";
export type JournalAction = "submit" | "approve" | "reject" | "post" | "reverse" | "edit";

export type JournalActors = {
  makerId: string;
  checkerId?: string;
  posterId?: string;
};

export type TransitionResult =
  { ok: true; next: JournalState | "REVERSAL_DRAFT" } | { ok: false; reason: string };

/**
 * Maker/Checker/Poster segregation of duties. Posted journals are immutable
 * (FIN-004): edit is always denied once POSTED, correction is a reversal
 * draft referencing the original. Direct-posting companies (owner policy,
 * PR #317) are a server-side policy choice and are not modelled here.
 */
export function journalTransition(
  state: JournalState,
  action: JournalAction,
  actorId: string,
  actors: JournalActors,
  options: { rejectReason?: string } = {},
): TransitionResult {
  if (!actorId) return { ok: false, reason: "actor required" };
  switch (action) {
    case "edit":
      if (state === "POSTED") return { ok: false, reason: "posted journal is immutable" };
      if (state !== "DRAFT" && state !== "REJECTED") {
        return { ok: false, reason: `cannot edit a ${state} journal` };
      }
      return actorId === actors.makerId
        ? { ok: true, next: state }
        : { ok: false, reason: "only the maker edits a draft" };
    case "submit":
      if (state !== "DRAFT" && state !== "REJECTED") {
        return { ok: false, reason: `cannot submit a ${state} journal` };
      }
      return actorId === actors.makerId
        ? { ok: true, next: "SUBMITTED" }
        : { ok: false, reason: "only the maker submits" };
    case "approve":
      if (state !== "SUBMITTED") return { ok: false, reason: `cannot approve a ${state} journal` };
      return actorId !== actors.makerId
        ? { ok: true, next: "APPROVED" }
        : { ok: false, reason: "maker cannot check own journal (SoD)" };
    case "reject":
      if (state !== "SUBMITTED") return { ok: false, reason: `cannot reject a ${state} journal` };
      if (actorId === actors.makerId) {
        return { ok: false, reason: "maker cannot reject own journal" };
      }
      if (!options.rejectReason?.trim()) return { ok: false, reason: "reject reason required" };
      return { ok: true, next: "REJECTED" };
    case "post":
      if (state !== "APPROVED") return { ok: false, reason: `cannot post a ${state} journal` };
      if (actorId === actors.makerId) return { ok: false, reason: "maker cannot post (SoD)" };
      if (actors.checkerId && actorId === actors.checkerId) {
        return { ok: false, reason: "checker cannot post (SoD)" };
      }
      return { ok: true, next: "POSTED" };
    case "reverse":
      if (state !== "POSTED") return { ok: false, reason: "only a posted journal can be reversed" };
      return { ok: true, next: "REVERSAL_DRAFT" };
  }
}
