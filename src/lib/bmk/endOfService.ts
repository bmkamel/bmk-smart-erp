/**
 * End-of-service benefit (EOSB) engine — UAE & Saudi Arabia (2026-12-18).
 *
 * Pure calculation core: integer minor units only, exact rational arithmetic
 * rounded once (half up), fail-closed validation, and a balanced journal
 * proposal for the EOSB provision. This module never saves or posts:
 * proposals go through the governed posting path (per-company policy), and
 * the server (RPC/RLS/audit) remains the authority once persistence tables/
 * RPCs are applied through an owner-approved Lovable managed migration.
 * No migration and no live-DB change accompany this code; RTM stays 0/106,
 * Blueprint stays review_candidate, and no live capability is claimed.
 *
 * Legal references (published sources checked 2026-12-18; reference only,
 * NOT legal advice — verify the current text and the employee's contract):
 * - UAE: Federal Decree-Law 33/2021, Article 51. No entitlement before one
 *   continuous year of service; 21 days of the last basic wage per year for
 *   the first five years, 30 days per year thereafter, fractions of a year
 *   pro-rated after the first year; daily wage = monthly basic / 30; the
 *   total is capped at two years' wage. The cap is applied here to
 *   24 x monthly BASIC wage as a documented conservative reading — the law
 *   caps by reference to total wage, so the lawful cap may be higher when
 *   allowances exist. The current law makes no reduction on resignation.
 * - Saudi Arabia: Labour Law Articles 84-85. Half a month of the last wage
 *   (actual wage including fixed allowances) per year for the first five
 *   years, one full month per year thereafter, fractions pro-rated; no
 *   minimum service when the relationship ends other than by resignation.
 *   On resignation: under 2 years nothing, 2-5 years (inclusive) one third,
 *   over 5 and under 10 years two thirds, 10 years or more the full amount.
 *   Article 87 exceptions (force majeure, marriage, childbirth) are out of
 *   scope. Special regimes (DIFC, ADGM, citizens' pension schemes) are out
 *   of scope for both jurisdictions.
 *
 * Service is entered as whole months; pro-rating by month is an operational
 * approximation of the statutory day-level fraction and is labelled as such
 * on screen.
 */
import {
  assertBalanced,
  balancedPair,
  type Dimensions,
  type JournalLineProposal,
} from "./financialEngines";

export type EosbJurisdiction = "UAE" | "SA";
export type EosbTermination = "end_of_relationship" | "resignation";

export type EndOfServiceInput = {
  jurisdiction: EosbJurisdiction;
  termination: EosbTermination;
  /** Whole months of continuous service (integer, 0..1200). */
  serviceMonths: number;
  /**
   * Monthly wage basis in minor units: UAE = last BASIC wage;
   * Saudi Arabia = last actual wage including fixed allowances.
   */
  monthlyWageMinor: number;
  /** Dr account: end-of-service benefit expense. */
  expenseAccount: string;
  /** Cr account: end-of-service benefit provision. */
  provisionAccount: string;
  dimensions: Dimensions;
};

export type EndOfServiceResult = {
  jurisdiction: EosbJurisdiction;
  termination: EosbTermination;
  serviceMonths: number;
  /** Full statutory entitlement before any resignation fraction (UAE: after cap). */
  fullEntitlementMinor: number;
  /** Resignation fraction applied as an exact rational (1/1 = no reduction). */
  fractionNumerator: number;
  fractionDenominator: number;
  /** Amount actually payable at termination. */
  payableMinor: number;
  /** UAE only: whether the two-year cap reduced the raw entitlement. */
  capApplied: boolean;
  /** UAE only: the conservative cap (24 x monthly basic); null for Saudi Arabia. */
  capMinor: number | null;
  /**
   * Increase in the full entitlement over the last 12 months of service —
   * the current-year provision charge before any resignation fraction.
   */
  currentYearAccrualMinor: number;
  /**
   * Balanced provision proposal for the TOTAL payable amount
   * (Dr EOSB expense / Cr EOSB provision). Empty when nothing is payable.
   * Proposal only: nothing is saved or posted by this engine.
   */
  lines: JournalLineProposal[];
};

/** Exact rational division rounded half up; inputs are non-negative integers. */
function divRoundHalfUp(numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new Error("EOSB arithmetic overflow: inputs exceed exact integer range");
  }
  return Math.floor((numerator + Math.floor(denominator / 2)) / denominator);
}

function validate(input: EndOfServiceInput): void {
  if (input.jurisdiction !== "UAE" && input.jurisdiction !== "SA") {
    throw new Error(`jurisdiction must be UAE or SA, got: ${String(input.jurisdiction)}`);
  }
  if (input.termination !== "end_of_relationship" && input.termination !== "resignation") {
    throw new Error(`termination is invalid: ${String(input.termination)}`);
  }
  if (
    !Number.isSafeInteger(input.serviceMonths) ||
    input.serviceMonths < 0 ||
    input.serviceMonths > 1200
  ) {
    throw new Error("serviceMonths must be an integer between 0 and 1200");
  }
  if (!Number.isSafeInteger(input.monthlyWageMinor) || input.monthlyWageMinor <= 0) {
    throw new Error("monthlyWageMinor must be a positive integer minor");
  }
  if (!input.expenseAccount) throw new Error("expenseAccount is required");
  if (!input.provisionAccount) throw new Error("provisionAccount is required");
  if (input.expenseAccount === input.provisionAccount) {
    throw new Error("expense and provision accounts must differ");
  }
  if (!input.dimensions?.companyId) throw new Error("companyId is required");
}

/** UAE raw (uncapped) entitlement; zero before 12 continuous months. */
function uaeRawMinor(monthlyBasicMinor: number, serviceMonths: number): number {
  if (serviceMonths < 12) return 0;
  const firstBandMonths = Math.min(serviceMonths, 60);
  const secondBandMonths = Math.max(0, serviceMonths - 60);
  // wage x (21 x first + 30 x second) / (12 x 30): days per year, daily = basic/30.
  return divRoundHalfUp(monthlyBasicMinor * (21 * firstBandMonths + 30 * secondBandMonths), 360);
}

function uaeFullMinor(monthlyBasicMinor: number, serviceMonths: number): number {
  return Math.min(uaeRawMinor(monthlyBasicMinor, serviceMonths), 24 * monthlyBasicMinor);
}

/** Saudi full entitlement before the Article 85 resignation fraction. */
function saudiFullMinor(monthlyWageMinor: number, serviceMonths: number): number {
  const firstBandMonths = Math.min(serviceMonths, 60);
  const secondBandMonths = Math.max(0, serviceMonths - 60);
  // wage x (first + 2 x second) / 24: half a month per year, then a full month.
  return divRoundHalfUp(monthlyWageMinor * (firstBandMonths + 2 * secondBandMonths), 24);
}

/** Article 85 resignation fraction as an exact rational. */
function saudiResignationFraction(serviceMonths: number): { num: number; den: number } {
  if (serviceMonths < 24) return { num: 0, den: 1 };
  if (serviceMonths <= 60) return { num: 1, den: 3 };
  if (serviceMonths < 120) return { num: 2, den: 3 };
  return { num: 1, den: 1 };
}

export function endOfServiceBenefit(input: EndOfServiceInput): EndOfServiceResult {
  validate(input);
  const { jurisdiction, termination, serviceMonths, monthlyWageMinor } = input;

  let fullEntitlementMinor: number;
  let capApplied = false;
  let capMinor: number | null = null;
  let fraction = { num: 1, den: 1 };

  if (jurisdiction === "UAE") {
    capMinor = 24 * monthlyWageMinor;
    const raw = uaeRawMinor(monthlyWageMinor, serviceMonths);
    capApplied = raw > capMinor;
    fullEntitlementMinor = Math.min(raw, capMinor);
    // Federal Decree-Law 33/2021 makes no reduction on resignation.
  } else {
    fullEntitlementMinor = saudiFullMinor(monthlyWageMinor, serviceMonths);
    if (termination === "resignation") fraction = saudiResignationFraction(serviceMonths);
  }

  const payableMinor =
    fraction.num === 0
      ? 0
      : divRoundHalfUp(fullEntitlementMinor * fraction.num, fraction.den);

  const priorMonths = Math.max(0, serviceMonths - 12);
  const priorFullMinor =
    jurisdiction === "UAE"
      ? uaeFullMinor(monthlyWageMinor, priorMonths)
      : saudiFullMinor(monthlyWageMinor, priorMonths);
  const currentYearAccrualMinor = Math.max(0, fullEntitlementMinor - priorFullMinor);

  const lines =
    payableMinor > 0
      ? balancedPair(input.expenseAccount, input.provisionAccount, payableMinor, input.dimensions)
      : [];
  if (lines.length > 0) assertBalanced(lines);

  return {
    jurisdiction,
    termination,
    serviceMonths,
    fullEntitlementMinor,
    fractionNumerator: fraction.num,
    fractionDenominator: fraction.den,
    payableMinor,
    capApplied,
    capMinor,
    currentYearAccrualMinor,
    lines,
  };
}
