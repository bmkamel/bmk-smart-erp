import { describe, expect, it } from "vitest";
import {
  advancePayrollRun,
  computePayslip,
  leaveBalance,
  leaveEncashmentMinor,
  loanBalanceAfter,
  loanSchedule,
  maskBankAccount,
  payrollRun,
  progressiveTax,
  retroAdjustment,
  wpsSummary,
  type PayslipInput,
} from "@/lib/bmk/payroll";

// HCM payroll acceptance examples (Nexus-5Batch-3/5). Rates, caps and
// brackets are caller inputs per jurisdiction; the numbers below are the
// worked example shown on the PayrollWorkspace screen, not enacted law.
const base: PayslipInput = {
  employeeId: "EMP-001",
  basicMinor: 1_000_000,
  taxableAllowancesMinor: 250_000,
  nonTaxableAllowancesMinor: 100_000,
  overtime: {
    hours: 10,
    baseMonthlyMinor: 1_000_000,
    workingDaysPerMonth: 26,
    hoursPerDay: 8,
    multiplierBps: 15_000,
  },
  bonusMinor: 50_000,
  socialInsurance: { employeeRateBps: 1_100, employerRateBps: 1_800, wageCapMinor: 1_200_000 },
  incomeTax: {
    brackets: [
      { upToMinor: 500_000, rateBps: 0 },
      { upToMinor: 1_000_000, rateBps: 1_000 },
      { upToMinor: null, rateBps: 1_500 },
    ],
    personalExemptionMinor: 50_000,
  },
  otherDeductionsMinor: 20_000,
  loan: { instalmentMinor: 150_000 },
  eosbAccrualBps: 500,
  accounts: {
    salaryExpense: "6200",
    netPayable: "2310",
    socialInsurancePayable: "2320",
    taxPayable: "2330",
    loanReceivable: "1410",
    otherDeductionsPayable: "2340",
    eosbProvision: "2350",
  },
  dimensions: { companyId: "company-1" },
};

describe("payroll payslip", () => {
  it("matches the worked acceptance example exactly", () => {
    const p = computePayslip(base);
    // Overtime: 10,000 x 10h x 150% / (26 x 8) = 721.15
    expect(p.overtimeMinor).toBe(72_115);
    expect(p.grossMinor).toBe(1_472_115);
    // Contributory wage 12,500 capped at 12,000.
    expect(p.contributoryWageMinor).toBe(1_200_000);
    expect(p.employeeInsuranceMinor).toBe(132_000);
    expect(p.employerInsuranceMinor).toBe(216_000);
    // Taxable: 14,721.15 - 1,000 non-taxable - 1,320 insurance - 500 exemption.
    expect(p.taxablePayMinor).toBe(1_190_115);
    // 0% to 5,000; 10% of 5,000 = 500; 15% of 1,901.15 = 285.17.
    expect(p.incomeTaxMinor).toBe(78_517);
    expect(p.loanDeductedMinor).toBe(150_000);
    expect(p.loanCarriedForwardMinor).toBe(0);
    expect(p.netMinor).toBe(1_091_598);
    expect(p.eosbAccrualMinor).toBe(50_000);
    expect(p.employerCostMinor).toBe(1_738_115);
    const debit = p.journal.reduce((s, l) => s + l.debitMinor, 0);
    const credit = p.journal.reduce((s, l) => s + l.creditMinor, 0);
    expect(debit).toBe(credit);
    expect(debit).toBe(p.employerCostMinor);
  });

  it("prorates basic and fixed allowances by paid days, not bonus/overtime", () => {
    const p = computePayslip({ ...base, paidDays: 15, periodDays: 30 });
    expect(p.proratedBasicMinor).toBe(500_000);
    expect(p.proratedTaxableAllowancesMinor).toBe(125_000);
    expect(p.bonusMinor).toBe(50_000);
    expect(p.overtimeMinor).toBe(72_115);
  });

  it("applies the contributory wage floor, but never on zero pay", () => {
    const floored = computePayslip({
      ...base,
      basicMinor: 100_000,
      taxableAllowancesMinor: 0,
      socialInsurance: { employeeRateBps: 1_100, employerRateBps: 1_800, wageFloorMinor: 300_000 },
    });
    expect(floored.contributoryWageMinor).toBe(300_000);
    const { overtime: _o, loan: _l, ...noExtras } = base;
    const unpaid = computePayslip({
      ...noExtras,
      paidDays: 0,
      bonusMinor: 0,
      otherDeductionsMinor: 0,
    });
    expect(unpaid.contributoryWageMinor).toBe(0);
    expect(unpaid.netMinor).toBe(0);
  });

  it("caps the loan instalment at 25% of take-home and carries the excess", () => {
    const p = computePayslip({ ...base, loan: { instalmentMinor: 500_000 } });
    // Take-home before loan 12,415.98; 25% floor = 3,103.99.
    expect(p.loanDeductedMinor).toBe(310_399);
    expect(p.loanCarriedForwardMinor).toBe(189_601);
    expect(p.netMinor).toBe(931_199);
  });

  it("fails closed on negative net, bad days and duplicate accounts", () => {
    expect(() => computePayslip({ ...base, otherDeductionsMinor: 2_000_000 })).toThrow(
      /net pay cannot be negative/,
    );
    expect(() => computePayslip({ ...base, paidDays: 31 })).toThrow(/cannot exceed/);
    expect(() =>
      computePayslip({ ...base, accounts: { ...base.accounts, taxPayable: "2310" } }),
    ).toThrow(/must differ/);
    expect(() => computePayslip({ ...base, basicMinor: 0 })).toThrow(/basicMinor/);
  });
});

describe("progressive tax", () => {
  it("taxes each band once and refuses uncovered amounts", () => {
    expect(progressiveTax(0, base.incomeTax.brackets)).toBe(0);
    expect(progressiveTax(500_000, base.incomeTax.brackets)).toBe(0);
    expect(progressiveTax(1_000_000, base.incomeTax.brackets)).toBe(50_000);
    expect(() => progressiveTax(2_000_000, [{ upToMinor: 1_000_000, rateBps: 1_000 }])).toThrow(
      /do not cover/,
    );
    expect(() =>
      progressiveTax(100, [
        { upToMinor: null, rateBps: 0 },
        { upToMinor: 200, rateBps: 1_000 },
      ]),
    ).toThrow(/only the top/);
  });
});

describe("payroll run and WPS", () => {
  const { overtime: _ot, loan: _ln, ...baseNoExtras } = base;
  const second = computePayslip({
    ...baseNoExtras,
    employeeId: "EMP-002",
    basicMinor: 600_000,
    taxableAllowancesMinor: 0,
    nonTaxableAllowancesMinor: 0,
    bonusMinor: 0,
    otherDeductionsMinor: 0,
    eosbAccrualBps: 0,
  });

  it("totals exactly and reconciles cost centres to employer cost", () => {
    const run = payrollRun([
      { payslip: computePayslip(base), costCenterId: "CC-ADMIN" },
      { payslip: second, costCenterId: "CC-OPS" },
    ]);
    expect(run.employeeCount).toBe(2);
    expect(run.netMinor).toBe(1_091_598 + second.netMinor);
    expect(run.costCenterTotals.reduce((s, c) => s + c.employerCostMinor, 0)).toBe(
      run.employerCostMinor,
    );
    expect(run.zeroNetEmployeeIds).toEqual([]);
  });

  it("refuses duplicate employees in a run or WPS file", () => {
    const p = computePayslip(base);
    expect(() =>
      payrollRun([
        { payslip: p, costCenterId: "A" },
        { payslip: p, costCenterId: "B" },
      ]),
    ).toThrow(/duplicate employee/);
    expect(() =>
      wpsSummary([
        { employeeId: "E1", netMinor: 100, bankAccount: "AE070331234567890123456" },
        { employeeId: "E1", netMinor: 100, bankAccount: "AE070339876543210987654" },
      ]),
    ).toThrow(/duplicate employee/);
  });

  it("WPS pays positive nets only, masks accounts and flags shared accounts", () => {
    const wps = wpsSummary([
      { employeeId: "E1", netMinor: 109_159, bankAccount: "AE07 0331 2345 6789 0123 456" },
      { employeeId: "E2", netMinor: 0, bankAccount: "AE070339876543210987654" },
      { employeeId: "E3", netMinor: 50_000, bankAccount: "AE070331234567890123456" },
    ]);
    expect(wps.totalMinor).toBe(159_159);
    expect(wps.excludedEmployeeIds).toEqual(["E2"]);
    expect(wps.payableLines[0]?.maskedAccount.endsWith("3456")).toBe(true);
    expect(wps.payableLines[0]?.maskedAccount).not.toContain("AE07");
    expect(wps.sharedAccountWarnings).toHaveLength(1);
    expect(wps.sharedAccountWarnings[0]).toContain("E1, E3");
    expect(() => maskBankAccount("123")).toThrow(/too short/);
  });
});

describe("leave and loans", () => {
  it("accrues leave by completed months and values encashment", () => {
    const balance = leaveBalance({ annualEntitlementDays: 30, completedMonths: 8, takenDays: 12 });
    expect(balance.accruedDays).toBe(20);
    expect(balance.balanceDays).toBe(8);
    // (10,000 + 2,500) x 8 / 30 = 3,333.33
    expect(
      leaveEncashmentMinor({
        monthlyBasicMinor: 1_000_000,
        monthlyFixedAllowancesMinor: 250_000,
        days: 8,
      }),
    ).toBe(333_333);
    expect(() =>
      leaveBalance({ annualEntitlementDays: 30, completedMonths: 8, takenDays: 21 }),
    ).toThrow(/exceeds/);
  });

  it("loan instalments sum exactly to principal; balance after k payments", () => {
    const schedule = loanSchedule(1_000_001, 3);
    expect(schedule.instalmentsMinor).toEqual([333_333, 333_333, 333_335]);
    expect(schedule.instalmentsMinor.reduce((s, v) => s + v, 0)).toBe(1_000_001);
    expect(loanBalanceAfter(1_200_000, 8, 3)).toBe(750_000);
    expect(loanBalanceAfter(1_200_000, 8, 8)).toBe(0);
    expect(() => loanBalanceAfter(1_200_000, 8, 9)).toThrow(/exceeds/);
  });
});

describe("run controls and retro", () => {
  it("enforces maker/checker separation through to paid", () => {
    let control = advancePayrollRun({ status: "draft" }, "maker");
    expect(control).toMatchObject({ status: "calculated", calculatedBy: "maker" });
    expect(() => advancePayrollRun(control, "maker")).toThrow(/cannot review/);
    control = advancePayrollRun(control, "checker");
    expect(() => advancePayrollRun(control, "maker")).toThrow(/cannot approve/);
    expect(() => advancePayrollRun(control, "checker")).toThrow(/cannot approve/);
    control = advancePayrollRun(control, "approver");
    expect(() => advancePayrollRun(control, "approver")).toThrow(/cannot pay/);
    control = advancePayrollRun(control, "payer");
    expect(control.status).toBe("paid");
    expect(() => advancePayrollRun(control, "anyone")).toThrow(/retro adjustment/);
  });

  it("reports retro arrears and recoveries signed, never netted silently", () => {
    const original = computePayslip(base);
    const corrected = computePayslip({ ...base, bonusMinor: 150_000 });
    const arrears = retroAdjustment(original, corrected);
    expect(arrears.direction).toBe("arrears");
    expect(arrears.grossDifferenceMinor).toBe(100_000);
    expect(arrears.netDifferenceMinor).toBeGreaterThan(0);
    expect(retroAdjustment(corrected, original).direction).toBe("recovery");
    expect(retroAdjustment(original, original).direction).toBe("none");
    expect(() => retroAdjustment(original, { ...corrected, employeeId: "EMP-999" })).toThrow(
      /same employee/,
    );
  });
});
