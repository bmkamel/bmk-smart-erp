import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  advancePayrollRun,
  computePayslip,
  leaveBalance,
  leaveEncashmentMinor,
  loanBalanceAfter,
  loanSchedule,
  payrollRun,
  wpsSummary,
  type PayrollRunControl,
} from "@/lib/bmk/payroll";

/**
 * HCM payroll screens: payslip, payroll run with WPS summary, leave and
 * employee loans, and run controls with maker/checker separation.
 * Calculation and balanced journal proposals only: nothing is saved, paid
 * or posted here, and no bank/WPS file is generated. Employee records,
 * attendance, persistence and file generation await an owner-approved
 * Lovable managed migration; salary data must stay restricted to
 * authorised roles server-side, and posting then follows the per-company
 * policy. Insurance rates, caps, tax brackets and multipliers are caller
 * inputs per the jurisdiction's enacted rules — reference, not legal or
 * tax advice. RTM stays 0/106, Blueprint stays review_candidate.
 */

type Label = (en: string, ar: string) => string;
type Tab = "payslip" | "run" | "leave" | "controls";

const toMinor = (major: string) => Math.round(Number(major || "0") * 100);
const toBps = (percent: string) => Math.round(Number(percent || "0") * 100);
const fmt = (minor: number) =>
  (minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      <Input
        type="number"
        dir="ltr"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function Result({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2 rounded-md border p-3" aria-label={title}>
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

const ACCOUNTS = {
  salaryExpense: "6200",
  netPayable: "2310",
  socialInsurancePayable: "2320",
  taxPayable: "2330",
  loanReceivable: "1410",
  otherDeductionsPayable: "2340",
  eosbProvision: "2350",
};

export function PayrollWorkspace({ companyId, arabic }: { companyId: string; arabic: boolean }) {
  const label: Label = (en, ar) => (arabic ? ar : en);
  const [tab, setTab] = useState<Tab>("payslip");
  // Acceptance example: basic 10,000 + taxable 2,500 + non-taxable 1,000,
  // 10 overtime hours at 150%, bonus 500; contributory wage capped at
  // 12,000 (employee 11%, employer 18%); tax 0/10/15% after a 500
  // exemption; other deductions 200; loan instalment 1,500; EOSB 5%.
  // Gross 14,721.15, net 10,915.98, employer cost 17,381.15.
  const [basic, setBasic] = useState("10000");
  const [taxableAllowances, setTaxableAllowances] = useState("2500");
  const [nonTaxableAllowances, setNonTaxableAllowances] = useState("1000");
  const [paidDays, setPaidDays] = useState("30");
  const [overtimeHours, setOvertimeHours] = useState("10");
  const [bonus, setBonus] = useState("500");
  const [employeeRate, setEmployeeRate] = useState("11");
  const [employerRate, setEmployerRate] = useState("18");
  const [wageCap, setWageCap] = useState("12000");
  const [exemption, setExemption] = useState("500");
  const [otherDeductions, setOtherDeductions] = useState("200");
  const [loanInstalment, setLoanInstalment] = useState("1500");
  const [entitlement, setEntitlement] = useState("30");
  const [completedMonths, setCompletedMonths] = useState("8");
  const [takenDays, setTakenDays] = useState("12");
  const [loanPrincipal, setLoanPrincipal] = useState("12000");
  const [loanCount, setLoanCount] = useState("8");
  const [control, setControl] = useState<PayrollRunControl>({ status: "draft" });
  const [controlError, setControlError] = useState<string | null>(null);

  const payslip = useMemo(() => {
    try {
      const value = computePayslip({
        employeeId: "EMP-001",
        basicMinor: toMinor(basic),
        taxableAllowancesMinor: toMinor(taxableAllowances),
        nonTaxableAllowancesMinor: toMinor(nonTaxableAllowances),
        paidDays: Number(paidDays),
        periodDays: 30,
        overtime: {
          hours: Number(overtimeHours),
          baseMonthlyMinor: toMinor(basic),
          workingDaysPerMonth: 26,
          hoursPerDay: 8,
          multiplierBps: 15_000,
        },
        bonusMinor: toMinor(bonus),
        socialInsurance: {
          employeeRateBps: toBps(employeeRate),
          employerRateBps: toBps(employerRate),
          wageCapMinor: toMinor(wageCap) || null,
        },
        incomeTax: {
          brackets: [
            { upToMinor: 500_000, rateBps: 0 },
            { upToMinor: 1_000_000, rateBps: 1_000 },
            { upToMinor: null, rateBps: 1_500 },
          ],
          personalExemptionMinor: toMinor(exemption),
        },
        otherDeductionsMinor: toMinor(otherDeductions),
        loan: { instalmentMinor: toMinor(loanInstalment) },
        eosbAccrualBps: 500,
        accounts: ACCOUNTS,
        dimensions: { companyId },
      });
      return { value, error: null as string | null };
    } catch (e) {
      return { value: null, error: e instanceof Error ? e.message : "Invalid input" };
    }
  }, [
    basic,
    taxableAllowances,
    nonTaxableAllowances,
    paidDays,
    overtimeHours,
    bonus,
    employeeRate,
    employerRate,
    wageCap,
    exemption,
    otherDeductions,
    loanInstalment,
    companyId,
  ]);

  const run = useMemo(() => {
    if (!payslip.value) return null;
    try {
      const second = computePayslip({
        employeeId: "EMP-002",
        basicMinor: 600_000,
        socialInsurance: {
          employeeRateBps: 1_100,
          employerRateBps: 1_800,
          wageCapMinor: 1_200_000,
        },
        incomeTax: {
          brackets: [
            { upToMinor: 500_000, rateBps: 0 },
            { upToMinor: 1_000_000, rateBps: 1_000 },
            { upToMinor: null, rateBps: 1_500 },
          ],
          personalExemptionMinor: 50_000,
        },
        accounts: ACCOUNTS,
        dimensions: { companyId },
      });
      const summary = payrollRun([
        { payslip: payslip.value, costCenterId: "CC-ADMIN" },
        { payslip: second, costCenterId: "CC-OPS" },
      ]);
      const wps = wpsSummary([
        {
          employeeId: "EMP-001",
          netMinor: payslip.value.netMinor,
          bankAccount: "AE070331234567890123456",
        },
        {
          employeeId: "EMP-002",
          netMinor: second.netMinor,
          bankAccount: "AE070339876543210987654",
        },
      ]);
      return { summary, wps };
    } catch {
      return null;
    }
  }, [payslip.value, companyId]);

  const leave = useMemo(() => {
    try {
      const balance = leaveBalance({
        annualEntitlementDays: Number(entitlement),
        completedMonths: Number(completedMonths),
        takenDays: Number(takenDays),
      });
      const encashment = leaveEncashmentMinor({
        monthlyBasicMinor: toMinor(basic),
        monthlyFixedAllowancesMinor: toMinor(taxableAllowances),
        days: balance.balanceDays,
      });
      return { balance, encashment, error: null as string | null };
    } catch (e) {
      return {
        balance: null,
        encashment: 0,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [entitlement, completedMonths, takenDays, basic, taxableAllowances]);

  const loan = useMemo(() => {
    try {
      const schedule = loanSchedule(toMinor(loanPrincipal), Number(loanCount));
      const balance = loanBalanceAfter(toMinor(loanPrincipal), Number(loanCount), 3);
      return { schedule, balance, error: null as string | null };
    } catch (e) {
      return {
        schedule: null,
        balance: 0,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [loanPrincipal, loanCount]);

  const tabs: { id: Tab; en: string; ar: string }[] = [
    { id: "payslip", en: "Payslip", ar: "كشف الراتب" },
    { id: "run", en: "Run & WPS", ar: "تشغيل الرواتب ونظام حماية الأجور" },
    { id: "leave", en: "Leave & loans", ar: "الإجازات والقروض" },
    { id: "controls", en: "Run controls", ar: "ضوابط التشغيل" },
  ];

  const actors = ["hr-maker", "hr-checker", "finance-approver", "treasury-payer"];
  const nextActor =
    control.status === "draft"
      ? actors[0]
      : control.status === "calculated"
        ? actors[1]
        : control.status === "reviewed"
          ? actors[2]
          : control.status === "approved"
            ? actors[3]
            : null;

  return (
    <section className="grid gap-4" aria-labelledby="payroll">
      <h2 id="payroll" className="text-xl font-semibold">
        {label("Human resources & payroll", "الموارد البشرية والرواتب")}
      </h2>
      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        {label(
          "Calculation and journal proposals only: nothing is saved, paid or posted from this screen, and no WPS file is generated. Employee records, attendance and persistence await an owner-approved managed migration; insurance rates, caps and tax brackets are inputs per the jurisdiction's enacted rules.",
          "حساب واقتراح قيود فقط: لا يُحفظ ولا يُصرف ولا يُرحَّل شيء من هذه الشاشة، ولا يُنشأ ملف لنظام حماية الأجور. سجلات الموظفين والحضور والحفظ تنتظر ترحيلاً مداراً بموافقة المالك، ونسب التأمينات وحدودها وشرائح الضريبة مدخلات وفق القواعد النافذة في الدولة.",
        )}
      </p>
      <div role="tablist" className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            size="sm"
            variant={tab === t.id ? "default" : "outline"}
            onClick={() => setTab(t.id)}
          >
            {label(t.en, t.ar)}
          </Button>
        ))}
      </div>

      {tab === "payslip" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Basic salary", "الراتب الأساسي")}
              value={basic}
              onChange={setBasic}
            />
            <Field
              label={label("Taxable allowances", "البدلات الخاضعة")}
              value={taxableAllowances}
              onChange={setTaxableAllowances}
            />
            <Field
              label={label("Non-taxable allowances", "البدلات المعفاة")}
              value={nonTaxableAllowances}
              onChange={setNonTaxableAllowances}
            />
            <Field
              label={label("Paid days (of 30)", "الأيام المدفوعة (من 30)")}
              value={paidDays}
              onChange={setPaidDays}
            />
            <Field
              label={label("Overtime hours (150%)", "ساعات العمل الإضافي (150%)")}
              value={overtimeHours}
              onChange={setOvertimeHours}
            />
            <Field label={label("Bonus", "المكافأة")} value={bonus} onChange={setBonus} />
            <Field
              label={label("Employee insurance %", "تأمينات الموظف %")}
              value={employeeRate}
              onChange={setEmployeeRate}
            />
            <Field
              label={label("Employer insurance %", "تأمينات صاحب العمل %")}
              value={employerRate}
              onChange={setEmployerRate}
            />
            <Field
              label={label("Contributory wage cap", "حد أجر الاشتراك")}
              value={wageCap}
              onChange={setWageCap}
            />
            <Field
              label={label("Personal exemption", "الإعفاء الشخصي")}
              value={exemption}
              onChange={setExemption}
            />
            <Field
              label={label("Other deductions", "خصومات أخرى")}
              value={otherDeductions}
              onChange={setOtherDeductions}
            />
            <Field
              label={label(
                "Loan instalment (capped at 25% of take-home)",
                "قسط القرض (بحد 25% من الصافي قبل القرض)",
              )}
              value={loanInstalment}
              onChange={setLoanInstalment}
            />
          </div>
          {payslip.error && (
            <p role="alert" className="text-sm text-destructive">
              {payslip.error}
            </p>
          )}
          {payslip.value && (
            <Result title={label("Payslip result", "نتيجة كشف الراتب")}>
              <p dir="ltr">
                {label("Gross", "الإجمالي")}: {fmt(payslip.value.grossMinor)} ·{" "}
                {label("Employee insurance", "تأمينات الموظف")}:{" "}
                {fmt(payslip.value.employeeInsuranceMinor)} · {label("Income tax", "ضريبة الدخل")}:{" "}
                {fmt(payslip.value.incomeTaxMinor)}
              </p>
              <p dir="ltr" className="text-lg font-semibold">
                {label("Net pay", "صافي الراتب")}: {fmt(payslip.value.netMinor)}
              </p>
              <p dir="ltr">
                {label("Employer cost", "تكلفة صاحب العمل")}: {fmt(payslip.value.employerCostMinor)}
                {payslip.value.loanCarriedForwardMinor > 0 &&
                  ` · ${label("Loan carried forward", "قسط مرحّل")}: ${fmt(payslip.value.loanCarriedForwardMinor)}`}
              </p>
              <ul dir="ltr" className="grid gap-1 text-sm">
                {payslip.value.journal.map((line) => (
                  <li key={line.accountCode}>
                    {line.debitMinor > 0 ? "Dr" : "Cr"} {line.accountCode}{" "}
                    {fmt(line.debitMinor || line.creditMinor)}
                  </li>
                ))}
              </ul>
            </Result>
          )}
        </>
      )}

      {tab === "run" && run && (
        <Result
          title={label("Payroll run and WPS summary", "تشغيل الرواتب وملخص نظام حماية الأجور")}
        >
          <p dir="ltr">
            {label("Employees", "الموظفون")}: {run.summary.employeeCount} ·{" "}
            {label("Total net", "إجمالي الصافي")}: {fmt(run.summary.netMinor)} ·{" "}
            {label("Employer cost", "تكلفة صاحب العمل")}: {fmt(run.summary.employerCostMinor)}
          </p>
          <ul dir="ltr" className="grid gap-1 text-sm">
            {run.summary.costCenterTotals.map((c) => (
              <li key={c.costCenterId}>
                {c.costCenterId}: {fmt(c.employerCostMinor)}
              </li>
            ))}
          </ul>
          <p dir="ltr">
            {label(
              "WPS total (positive nets only)",
              "إجمالي نظام حماية الأجور (الصافي الموجب فقط)",
            )}
            : {fmt(run.wps.totalMinor)}
          </p>
          <ul dir="ltr" className="grid gap-1 text-sm">
            {run.wps.payableLines.map((l) => (
              <li key={l.employeeId}>
                {l.employeeId}: {fmt(l.netMinor)} → {l.maskedAccount}
              </li>
            ))}
          </ul>
          {run.wps.sharedAccountWarnings.length > 0 && (
            <p role="alert" className="text-sm text-destructive">
              {run.wps.sharedAccountWarnings.join("; ")}
            </p>
          )}
        </Result>
      )}

      {tab === "leave" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Annual leave entitlement (days)", "استحقاق الإجازة السنوية (أيام)")}
              value={entitlement}
              onChange={setEntitlement}
            />
            <Field
              label={label("Completed months", "الأشهر المكتملة")}
              value={completedMonths}
              onChange={setCompletedMonths}
            />
            <Field
              label={label("Leave taken (days)", "الإجازة المستهلكة (أيام)")}
              value={takenDays}
              onChange={setTakenDays}
            />
            <Field
              label={label("Loan principal", "أصل القرض")}
              value={loanPrincipal}
              onChange={setLoanPrincipal}
            />
            <Field
              label={label("Loan instalments", "عدد الأقساط")}
              value={loanCount}
              onChange={setLoanCount}
            />
          </div>
          {(leave.error || loan.error) && (
            <p role="alert" className="text-sm text-destructive">
              {leave.error ?? loan.error}
            </p>
          )}
          {leave.balance && (
            <Result title={label("Leave balance", "رصيد الإجازة")}>
              <p dir="ltr">
                {label("Accrued", "المستحق")}: {leave.balance.accruedDays} ·{" "}
                {label("Taken", "المستهلك")}: {leave.balance.takenDays} ·{" "}
                {label("Balance", "الرصيد")}: {leave.balance.balanceDays} {label("days", "يوماً")}
              </p>
              <p dir="ltr">
                {label("Encashment value of the balance", "قيمة صرف الرصيد")}:{" "}
                {fmt(leave.encashment)}
              </p>
            </Result>
          )}
          {loan.schedule && (
            <Result title={label("Employee loan schedule", "جدول قرض الموظف")}>
              <p dir="ltr">{loan.schedule.instalmentsMinor.map((v) => fmt(v)).join(" · ")}</p>
              <p dir="ltr">
                {label("Balance after 3 instalments", "الرصيد بعد 3 أقساط")}: {fmt(loan.balance)}
              </p>
            </Result>
          )}
        </>
      )}

      {tab === "controls" && (
        <Result title={label("Maker / checker run controls", "ضوابط التشغيل وفصل المهام")}>
          <p dir="ltr">
            {label("Status", "الحالة")}: {control.status}
            {control.calculatedBy && ` · ${label("calculated by", "حسبه")} ${control.calculatedBy}`}
            {control.reviewedBy && ` · ${label("reviewed by", "راجعه")} ${control.reviewedBy}`}
            {control.approvedBy && ` · ${label("approved by", "اعتمده")} ${control.approvedBy}`}
            {control.paidBy && ` · ${label("paid by", "صرفه")} ${control.paidBy}`}
          </p>
          <p className="text-sm text-muted-foreground">
            {label(
              "The calculator cannot review or approve the run, and the approver cannot pay it. A paid run cannot change; corrections use a retro adjustment.",
              "لا يجوز لمن حسب التشغيل أن يراجعه أو يعتمده، ولا يجوز لمن اعتمده أن يصرفه. ولا يتغير تشغيل مصروف؛ وتتم التصحيحات بتسوية بأثر رجعي.",
            )}
          </p>
          {controlError && (
            <p role="alert" className="text-sm text-destructive">
              {controlError}
            </p>
          )}
          {nextActor && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  try {
                    setControl(advancePayrollRun(control, nextActor));
                    setControlError(null);
                  } catch (e) {
                    setControlError(e instanceof Error ? e.message : "Invalid transition");
                  }
                }}
              >
                {label(`Advance as ${nextActor}`, `التقدم بصفة ${nextActor}`)}
              </Button>
              {control.calculatedBy && control.status === "calculated" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    try {
                      setControl(advancePayrollRun(control, control.calculatedBy ?? ""));
                      setControlError(null);
                    } catch (e) {
                      setControlError(e instanceof Error ? e.message : "Invalid transition");
                    }
                  }}
                >
                  {label("Try self-review (must fail)", "محاولة المراجعة الذاتية (يجب أن تفشل)")}
                </Button>
              )}
            </div>
          )}
        </Result>
      )}
    </section>
  );
}
