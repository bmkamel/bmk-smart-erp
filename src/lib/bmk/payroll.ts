/**
 * HCM payroll engine — payslip, payroll run, WPS summary, leave, employee
 * loans and run controls (Nexus-5Batch-3/5, 2026-12-18).
 *
 * The `hr_payroll` module code already exists (trial signup, RTM ENT-001)
 * but had no area, screen or calculation core; end-of-service was the only
 * people calculation in the product. This is that missing core: pure
 * calculation/state logic in integer minor units with fail-closed
 * validation and balanced journal proposals.
 *
 * Jurisdiction honesty: social-insurance rates, wage caps/floors, tax
 * brackets, exemptions, overtime multipliers, deduction caps and EOSB
 * accrual rates are caller inputs, never hard-coded law. Egypt, Saudi
 * Arabia (GOSI/WPS) and the UAE (GPSSA/WPS) differ and change; the caller
 * supplies the enacted parameters for the company and period, exactly as
 * the income-tax core takes enacted rates. Nothing here saves, pays or
 * posts: employee records, attendance, bank/WPS files and persistence
 * await an owner-approved Lovable managed migration (0070-0076 also still
 * code only), salary data stays restricted to authorised roles server-side,
 * and posting follows the per-company policy. RTM stays 0/106, Blueprint
 * stays review_candidate; no live payroll capability is claimed.
 *
 * Rules implemented:
 * - Payslip: basic + fixed allowances prorated by paid days, overtime from
 *   an exact rational hourly rate, bonus; social insurance on the
 *   contributory wage bounded by caller floor/cap, employee and employer
 *   shares separate; progressive income tax on taxable pay after
 *   non-taxable items, employee insurance and the personal exemption;
 *   other deductions; a loan instalment capped at a caller share of
 *   take-home before the loan, with any excess carried forward, never a
 *   negative net; employer cost = gross + employer insurance + EOSB
 *   accrual. The journal proposal balances exactly.
 * - Run: duplicate employees refused, totals are exact sums, cost-centre
 *   totals reconcile to employer cost, zero/negative nets are listed, not
 *   silently dropped.
 * - WPS summary: only positive nets are payable lines, the file total
 *   equals the sum of lines, duplicate bank accounts across employees are
 *   flagged, and account identifiers are masked for display.
 * - Leave: accrual by completed months capped at the annual entitlement,
 *   balance never negative, encashment valued on basic + fixed allowances.
 * - Loans: equal instalments summing exactly to principal (final instalment
 *   absorbs rounding), early-settlement balance after k payments.
 * - Controls: draft -> calculated -> reviewed -> approved -> paid, with
 *   maker/checker separation (calculator cannot approve, approver cannot
 *   pay) and fail-closed transitions; a paid run cannot be recalculated.
 * - Retro: arrears between an original and a corrected payslip, signed,
 *   so an overpayment is recovered visibly, never netted away silently.
 */
import { assertBalanced, type Dimensions, type JournalLineProposal } from "./financialEngines";

function assertMinor(value: number, name: string, allowZero = false): void {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`${name} must be a ${allowZero ? "non-negative" : "positive"} integer minor`);
  }
}
function assertBps(value: number, name: string, max = 10_000): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) {
    throw new Error(`${name} must be an integer between 0 and ${max} basis points`);
  }
}
function assertCount(value: number, name: string, allowZero = false): void {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`${name} must be a ${allowZero ? "non-negative" : "positive"} integer`);
  }
}
/** Exact rational amount * numerator / denominator, rounded half up once. */
function prorate(amountMinor: number, numerator: number, denominator: number): number {
  const n = BigInt(amountMinor) * BigInt(numerator);
  const d = BigInt(denominator);
  return Number((2n * n + d) / (2n * d));
}
/** Basis-points share, rounded half up once. */
function share(amountMinor: number, bps: number): number {
  return prorate(amountMinor, bps, 10_000);
}

// ---------------------------------------------------------------- payslip
export type TaxBracket = {
  /** Upper bound of the band in minor units; null = open-ended top band. */
  upToMinor: number | null;
  rateBps: number;
};

export type PayslipInput = {
  employeeId: string;
  basicMinor: number;
  /** Fixed allowances that count toward the contributory/taxable wage. */
  taxableAllowancesMinor?: number;
  /** Fixed allowances exempt from tax (caller/jurisdiction decision). */
  nonTaxableAllowancesMinor?: number;
  /** Paid days in the period; defaults to the full period. */
  paidDays?: number;
  periodDays?: number;
  overtime?: {
    hours: number;
    /** Monthly wage the hourly rate derives from (usually basic). */
    baseMonthlyMinor: number;
    workingDaysPerMonth: number;
    hoursPerDay: number;
    /** e.g. 15000 = 150% of the hourly rate. */
    multiplierBps: number;
  };
  bonusMinor?: number;
  socialInsurance: {
    employeeRateBps: number;
    employerRateBps: number;
    /** Contributory wage floor/cap in minor units; cap null = uncapped. */
    wageFloorMinor?: number;
    wageCapMinor?: number | null;
    /** Include taxable allowances in the contributory wage. Default true. */
    includeTaxableAllowances?: boolean;
  };
  incomeTax: {
    brackets: readonly TaxBracket[];
    personalExemptionMinor?: number;
    /** Deduct employee social insurance from taxable pay. Default true. */
    deductEmployeeInsurance?: boolean;
  };
  otherDeductionsMinor?: number;
  loan?: {
    instalmentMinor: number;
    /** Cap as bps of take-home before the loan. Default 2500 (25%). */
    maxShareOfTakeHomeBps?: number;
  };
  /** Employer EOSB accrual as bps of (prorated) basic. Caller policy. */
  eosbAccrualBps?: number;
  accounts: {
    salaryExpense: string;
    netPayable: string;
    socialInsurancePayable: string;
    taxPayable: string;
    loanReceivable: string;
    otherDeductionsPayable: string;
    eosbProvision: string;
  };
  dimensions: Dimensions;
};

export type Payslip = {
  employeeId: string;
  proratedBasicMinor: number;
  proratedTaxableAllowancesMinor: number;
  proratedNonTaxableAllowancesMinor: number;
  overtimeMinor: number;
  bonusMinor: number;
  grossMinor: number;
  contributoryWageMinor: number;
  employeeInsuranceMinor: number;
  employerInsuranceMinor: number;
  taxablePayMinor: number;
  incomeTaxMinor: number;
  otherDeductionsMinor: number;
  loanDeductedMinor: number;
  /** Instalment not deducted because of the cap; carried to next period. */
  loanCarriedForwardMinor: number;
  netMinor: number;
  eosbAccrualMinor: number;
  employerCostMinor: number;
  journal: JournalLineProposal[];
};

export function progressiveTax(taxableMinor: number, brackets: readonly TaxBracket[]): number {
  assertMinor(taxableMinor, "taxableMinor", true);
  if (brackets.length === 0) throw new Error("tax brackets must not be empty");
  let lower = 0;
  let tax = 0;
  for (const [i, bracket] of brackets.entries()) {
    assertBps(bracket.rateBps, "bracket rateBps");
    const isLast = i === brackets.length - 1;
    if (bracket.upToMinor === null) {
      if (!isLast) throw new Error("only the top tax bracket may be open-ended");
    } else {
      assertMinor(bracket.upToMinor, "bracket upToMinor");
      if (bracket.upToMinor <= lower) throw new Error("tax brackets must ascend");
    }
    const upper = bracket.upToMinor ?? taxableMinor;
    const inBand = Math.max(0, Math.min(taxableMinor, upper) - lower);
    tax += share(inBand, bracket.rateBps);
    lower = upper;
    if (taxableMinor <= upper) break;
  }
  if (brackets[brackets.length - 1]?.upToMinor !== null && taxableMinor > lower) {
    throw new Error("tax brackets do not cover the taxable amount; add an open-ended top band");
  }
  return tax;
}

export function computePayslip(input: PayslipInput): Payslip {
  if (!input.employeeId) throw new Error("employeeId is required");
  assertMinor(input.basicMinor, "basicMinor");
  const taxableAllowances = input.taxableAllowancesMinor ?? 0;
  const nonTaxableAllowances = input.nonTaxableAllowancesMinor ?? 0;
  assertMinor(taxableAllowances, "taxableAllowancesMinor", true);
  assertMinor(nonTaxableAllowances, "nonTaxableAllowancesMinor", true);
  const periodDays = input.periodDays ?? 30;
  const paidDays = input.paidDays ?? periodDays;
  assertCount(periodDays, "periodDays");
  assertCount(paidDays, "paidDays", true);
  if (paidDays > periodDays) throw new Error("paidDays cannot exceed periodDays");

  const proratedBasic = prorate(input.basicMinor, paidDays, periodDays);
  const proratedTaxable = prorate(taxableAllowances, paidDays, periodDays);
  const proratedNonTaxable = prorate(nonTaxableAllowances, paidDays, periodDays);

  let overtime = 0;
  if (input.overtime) {
    const o = input.overtime;
    assertCount(o.hours, "overtime hours", true);
    assertMinor(o.baseMonthlyMinor, "overtime baseMonthlyMinor");
    assertCount(o.workingDaysPerMonth, "workingDaysPerMonth");
    assertCount(o.hoursPerDay, "hoursPerDay");
    assertBps(o.multiplierBps, "overtime multiplierBps", 100_000);
    // base * hours * multiplier / (days * hoursPerDay), exact rational.
    overtime = Number(
      (2n * BigInt(o.baseMonthlyMinor) * BigInt(o.hours) * BigInt(o.multiplierBps) +
        BigInt(o.workingDaysPerMonth * o.hoursPerDay * 10_000)) /
        (2n * BigInt(o.workingDaysPerMonth * o.hoursPerDay * 10_000)),
    );
  }
  const bonus = input.bonusMinor ?? 0;
  assertMinor(bonus, "bonusMinor", true);
  const gross = proratedBasic + proratedTaxable + proratedNonTaxable + overtime + bonus;

  const si = input.socialInsurance;
  assertBps(si.employeeRateBps, "employeeRateBps");
  assertBps(si.employerRateBps, "employerRateBps");
  const floor = si.wageFloorMinor ?? 0;
  assertMinor(floor, "wageFloorMinor", true);
  const cap = si.wageCapMinor ?? null;
  if (cap !== null) {
    assertMinor(cap, "wageCapMinor");
    if (cap < floor) throw new Error("wageCapMinor cannot be below wageFloorMinor");
  }
  const contributoryRaw =
    proratedBasic + (si.includeTaxableAllowances === false ? 0 : proratedTaxable);
  // No pay in the period means no contributory wage, floor notwithstanding.
  const contributory =
    contributoryRaw === 0
      ? 0
      : Math.min(Math.max(contributoryRaw, floor), cap ?? Number.MAX_SAFE_INTEGER);
  const employeeInsurance = share(contributory, si.employeeRateBps);
  const employerInsurance = share(contributory, si.employerRateBps);

  const exemption = input.incomeTax.personalExemptionMinor ?? 0;
  assertMinor(exemption, "personalExemptionMinor", true);
  const taxablePay = Math.max(
    0,
    gross -
      proratedNonTaxable -
      (input.incomeTax.deductEmployeeInsurance === false ? 0 : employeeInsurance) -
      exemption,
  );
  const incomeTax = progressiveTax(taxablePay, input.incomeTax.brackets);

  const otherDeductions = input.otherDeductionsMinor ?? 0;
  assertMinor(otherDeductions, "otherDeductionsMinor", true);
  const takeHomeBeforeLoan = gross - employeeInsurance - incomeTax - otherDeductions;
  if (takeHomeBeforeLoan < 0) {
    throw new Error(
      `deductions exceed gross pay for ${input.employeeId}; net pay cannot be negative`,
    );
  }
  let loanDeducted = 0;
  let loanCarriedForward = 0;
  if (input.loan) {
    assertMinor(input.loan.instalmentMinor, "loan instalmentMinor", true);
    const maxShare = input.loan.maxShareOfTakeHomeBps ?? 2_500;
    assertBps(maxShare, "maxShareOfTakeHomeBps");
    const capAmount = Math.floor((takeHomeBeforeLoan * maxShare) / 10_000);
    loanDeducted = Math.min(input.loan.instalmentMinor, capAmount);
    loanCarriedForward = input.loan.instalmentMinor - loanDeducted;
  }
  const net = takeHomeBeforeLoan - loanDeducted;

  const eosbBps = input.eosbAccrualBps ?? 0;
  assertBps(eosbBps, "eosbAccrualBps");
  const eosbAccrual = share(proratedBasic, eosbBps);
  const employerCost = gross + employerInsurance + eosbAccrual;

  const a = input.accounts;
  const codes = Object.values(a);
  if (codes.some((c) => !c)) throw new Error("all payroll journal accounts are required");
  if (new Set(codes).size !== codes.length) throw new Error("payroll journal accounts must differ");
  const credit = (accountCode: string, amount: number): JournalLineProposal[] =>
    amount === 0 ? [] : [{ accountCode, debitMinor: 0, creditMinor: amount, ...input.dimensions }];
  const journal: JournalLineProposal[] = [
    {
      accountCode: a.salaryExpense,
      debitMinor: employerCost,
      creditMinor: 0,
      ...input.dimensions,
    },
    ...credit(a.netPayable, net),
    ...credit(a.socialInsurancePayable, employeeInsurance + employerInsurance),
    ...credit(a.taxPayable, incomeTax),
    ...credit(a.loanReceivable, loanDeducted),
    ...credit(a.otherDeductionsPayable, otherDeductions),
    ...credit(a.eosbProvision, eosbAccrual),
  ];
  if (employerCost > 0) assertBalanced(journal);

  return {
    employeeId: input.employeeId,
    proratedBasicMinor: proratedBasic,
    proratedTaxableAllowancesMinor: proratedTaxable,
    proratedNonTaxableAllowancesMinor: proratedNonTaxable,
    overtimeMinor: overtime,
    bonusMinor: bonus,
    grossMinor: gross,
    contributoryWageMinor: contributory,
    employeeInsuranceMinor: employeeInsurance,
    employerInsuranceMinor: employerInsurance,
    taxablePayMinor: taxablePay,
    incomeTaxMinor: incomeTax,
    otherDeductionsMinor: otherDeductions,
    loanDeductedMinor: loanDeducted,
    loanCarriedForwardMinor: loanCarriedForward,
    netMinor: net,
    eosbAccrualMinor: eosbAccrual,
    employerCostMinor: employerCost,
    journal,
  };
}

// ------------------------------------------------------------------- run
export type PayrollRunLine = { payslip: Payslip; costCenterId: string };
export type PayrollRun = {
  lines: PayrollRunLine[];
  employeeCount: number;
  grossMinor: number;
  netMinor: number;
  employeeInsuranceMinor: number;
  employerInsuranceMinor: number;
  incomeTaxMinor: number;
  employerCostMinor: number;
  /** Employer cost per cost centre; sums exactly to employerCostMinor. */
  costCenterTotals: { costCenterId: string; employerCostMinor: number; netMinor: number }[];
  /** Employees with zero net: reported, never silently dropped. */
  zeroNetEmployeeIds: string[];
};

export function payrollRun(lines: readonly PayrollRunLine[]): PayrollRun {
  if (lines.length === 0) throw new Error("a payroll run needs at least one employee");
  const seen = new Set<string>();
  for (const { payslip, costCenterId } of lines) {
    if (!costCenterId) throw new Error("costCenterId is required for every run line");
    if (seen.has(payslip.employeeId)) {
      throw new Error(`duplicate employee in payroll run: ${payslip.employeeId}`);
    }
    seen.add(payslip.employeeId);
  }
  const sum = (pick: (p: Payslip) => number) => lines.reduce((s, l) => s + pick(l.payslip), 0);
  const byCenter = new Map<string, { employerCostMinor: number; netMinor: number }>();
  for (const { payslip, costCenterId } of lines) {
    const entry = byCenter.get(costCenterId) ?? { employerCostMinor: 0, netMinor: 0 };
    entry.employerCostMinor += payslip.employerCostMinor;
    entry.netMinor += payslip.netMinor;
    byCenter.set(costCenterId, entry);
  }
  return {
    lines: [...lines],
    employeeCount: lines.length,
    grossMinor: sum((p) => p.grossMinor),
    netMinor: sum((p) => p.netMinor),
    employeeInsuranceMinor: sum((p) => p.employeeInsuranceMinor),
    employerInsuranceMinor: sum((p) => p.employerInsuranceMinor),
    incomeTaxMinor: sum((p) => p.incomeTaxMinor),
    employerCostMinor: sum((p) => p.employerCostMinor),
    costCenterTotals: [...byCenter.entries()]
      .map(([costCenterId, v]) => ({ costCenterId, ...v }))
      .sort((x, y) => x.costCenterId.localeCompare(y.costCenterId)),
    zeroNetEmployeeIds: lines
      .filter((l) => l.payslip.netMinor === 0)
      .map((l) => l.payslip.employeeId),
  };
}

// ------------------------------------------------------------------- WPS
export type WpsLine = { employeeId: string; netMinor: number; bankAccount: string };
export type WpsSummary = {
  payableLines: { employeeId: string; netMinor: number; maskedAccount: string }[];
  /** Zero-net employees excluded from the file, listed for follow-up. */
  excludedEmployeeIds: string[];
  totalMinor: number;
  /** Bank accounts shared by more than one employee: a fraud/error flag. */
  sharedAccountWarnings: string[];
};

/** Mask all but the last four characters; salary bank data is restricted. */
export function maskBankAccount(account: string): string {
  const compact = account.replace(/\s+/g, "");
  if (compact.length < 8) throw new Error("bank account identifier is too short to mask safely");
  return `${"*".repeat(compact.length - 4)}${compact.slice(-4)}`;
}

export function wpsSummary(lines: readonly WpsLine[]): WpsSummary {
  if (lines.length === 0) throw new Error("a WPS summary needs at least one employee");
  const seen = new Set<string>();
  const accountOwners = new Map<string, string[]>();
  for (const line of lines) {
    if (!line.employeeId) throw new Error("employeeId is required");
    if (seen.has(line.employeeId)) throw new Error(`duplicate employee in WPS: ${line.employeeId}`);
    seen.add(line.employeeId);
    assertMinor(line.netMinor, "netMinor", true);
    const compact = line.bankAccount.replace(/\s+/g, "");
    if (!compact) throw new Error(`bank account is required for ${line.employeeId}`);
    accountOwners.set(compact, [...(accountOwners.get(compact) ?? []), line.employeeId]);
  }
  const payable = lines.filter((l) => l.netMinor > 0);
  return {
    payableLines: payable.map((l) => ({
      employeeId: l.employeeId,
      netMinor: l.netMinor,
      maskedAccount: maskBankAccount(l.bankAccount),
    })),
    excludedEmployeeIds: lines.filter((l) => l.netMinor === 0).map((l) => l.employeeId),
    totalMinor: payable.reduce((s, l) => s + l.netMinor, 0),
    sharedAccountWarnings: [...accountOwners.entries()]
      .filter(([, owners]) => owners.length > 1)
      .map(([account, owners]) => `${maskBankAccount(account)} shared by ${owners.join(", ")}`),
  };
}

// ----------------------------------------------------------------- leave
export type LeaveBalance = {
  entitlementDays: number;
  accruedDays: number;
  takenDays: number;
  balanceDays: number;
};

export function leaveBalance(input: {
  annualEntitlementDays: number;
  completedMonths: number;
  takenDays: number;
  carriedForwardDays?: number;
}): LeaveBalance {
  assertCount(input.annualEntitlementDays, "annualEntitlementDays");
  assertCount(input.completedMonths, "completedMonths", true);
  if (input.completedMonths > 12)
    throw new Error("completedMonths cannot exceed 12 in a leave year");
  assertCount(input.takenDays, "takenDays", true);
  const carried = input.carriedForwardDays ?? 0;
  assertCount(carried, "carriedForwardDays", true);
  const accrued = Math.min(
    input.annualEntitlementDays,
    Math.floor((input.annualEntitlementDays * input.completedMonths) / 12),
  );
  const balance = carried + accrued - input.takenDays;
  if (balance < 0) throw new Error("leave taken exceeds accrued plus carried-forward balance");
  return {
    entitlementDays: input.annualEntitlementDays,
    accruedDays: accrued,
    takenDays: input.takenDays,
    balanceDays: balance,
  };
}

/** Encashment of unused leave on basic + fixed allowances, caller divisor. */
export function leaveEncashmentMinor(input: {
  monthlyBasicMinor: number;
  monthlyFixedAllowancesMinor?: number;
  days: number;
  divisorDays?: number;
}): number {
  assertMinor(input.monthlyBasicMinor, "monthlyBasicMinor");
  const fixed = input.monthlyFixedAllowancesMinor ?? 0;
  assertMinor(fixed, "monthlyFixedAllowancesMinor", true);
  assertCount(input.days, "days", true);
  const divisor = input.divisorDays ?? 30;
  assertCount(divisor, "divisorDays");
  return prorate(input.monthlyBasicMinor + fixed, input.days, divisor);
}

// ----------------------------------------------------------------- loans
export type LoanSchedule = {
  instalmentsMinor: number[];
  totalMinor: number;
};

export function loanSchedule(principalMinor: number, instalmentCount: number): LoanSchedule {
  assertMinor(principalMinor, "principalMinor");
  assertCount(instalmentCount, "instalmentCount");
  const base = Math.floor(principalMinor / instalmentCount);
  const instalments = Array.from({ length: instalmentCount }, (_, i) =>
    i === instalmentCount - 1 ? principalMinor - base * (instalmentCount - 1) : base,
  );
  return { instalmentsMinor: instalments, totalMinor: principalMinor };
}

export function loanBalanceAfter(
  principalMinor: number,
  instalmentCount: number,
  paidInstalments: number,
): number {
  assertCount(paidInstalments, "paidInstalments", true);
  if (paidInstalments > instalmentCount) throw new Error("paidInstalments exceeds the schedule");
  const { instalmentsMinor } = loanSchedule(principalMinor, instalmentCount);
  return instalmentsMinor.slice(paidInstalments).reduce((s, v) => s + v, 0);
}

// -------------------------------------------------------------- controls
export type PayrollRunStatus = "draft" | "calculated" | "reviewed" | "approved" | "paid";
export type PayrollRunControl = {
  status: PayrollRunStatus;
  calculatedBy?: string;
  reviewedBy?: string;
  approvedBy?: string;
  paidBy?: string;
};

const NEXT: Record<PayrollRunStatus, PayrollRunStatus | null> = {
  draft: "calculated",
  calculated: "reviewed",
  reviewed: "approved",
  approved: "paid",
  paid: null,
};

/**
 * Advance a payroll run one step with maker/checker separation: the
 * calculator cannot review or approve, and the approver cannot pay.
 * Any other transition (skipping, reversing, touching a paid run) fails.
 */
export function advancePayrollRun(control: PayrollRunControl, actorId: string): PayrollRunControl {
  if (!actorId) throw new Error("actorId is required");
  const next = NEXT[control.status];
  if (!next) throw new Error("a paid payroll run cannot change; use a retro adjustment");
  if (next === "reviewed" && actorId === control.calculatedBy) {
    throw new Error("the calculator cannot review their own payroll run");
  }
  if (next === "approved" && (actorId === control.calculatedBy || actorId === control.reviewedBy)) {
    throw new Error("the calculator or reviewer cannot approve the payroll run");
  }
  if (next === "paid" && actorId === control.approvedBy) {
    throw new Error("the approver cannot pay the payroll run");
  }
  return {
    ...control,
    status: next,
    ...(next === "calculated" ? { calculatedBy: actorId } : {}),
    ...(next === "reviewed" ? { reviewedBy: actorId } : {}),
    ...(next === "approved" ? { approvedBy: actorId } : {}),
    ...(next === "paid" ? { paidBy: actorId } : {}),
  };
}

// ----------------------------------------------------------------- retro
export type RetroAdjustment = {
  employeeId: string;
  grossDifferenceMinor: number;
  netDifferenceMinor: number;
  /** Positive: arrears owed to the employee. Negative: recovery due. */
  direction: "arrears" | "recovery" | "none";
};

export function retroAdjustment(original: Payslip, corrected: Payslip): RetroAdjustment {
  if (original.employeeId !== corrected.employeeId) {
    throw new Error("retro adjustment needs the same employee on both payslips");
  }
  const netDifference = corrected.netMinor - original.netMinor;
  return {
    employeeId: original.employeeId,
    grossDifferenceMinor: corrected.grossMinor - original.grossMinor,
    netDifferenceMinor: netDifference,
    direction: netDifference > 0 ? "arrears" : netDifference < 0 ? "recovery" : "none",
  };
}
