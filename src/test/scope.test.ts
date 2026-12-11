import { describe, expect, it } from "vitest";
import { demoSessionProvider as p } from "@/lib/session/demo-provider";
import {
  initialScope,
  isExpired,
  permittedBranches,
  permittedCompanies,
  selectBranch,
  selectCompany,
} from "@/lib/session/scope";

const tenant = p.getTenant("t-demo")!;
const grp = { ...p.listPersonas().find((x) => x.id === "grp")!.session, expiresAt: 10 };

describe("scope rules", () => {
  it("shows only assigned companies and branches", () => {
    expect(permittedCompanies(grp, tenant).map((c) => c.id)).toEqual(["c-nt", "c-nl"]);
    expect(permittedBranches(grp, tenant, "c-nt").map((b) => b.id)).toEqual(["b-cai", "b-alx"]);
  });
  it("resets branch when company changes", () => {
    let s = initialScope(grp, tenant);
    s = selectBranch(grp, tenant, s, "b-alx");
    expect(s.branchId).toBe("b-alx");
    expect(selectCompany(grp, tenant, "c-nl")).toEqual({ companyId: "c-nl", branchId: "b-sue" });
  });
  it("rejects unassigned company or branch", () => {
    expect(selectCompany(grp, tenant, "c-gi")).toEqual({ companyId: null, branchId: null });
    const s = initialScope(grp, tenant);
    expect(selectBranch(grp, tenant, s, "b-asw")).toEqual(s);
  });
  it("detects expiry", () => {
    expect(isExpired(grp, 10)).toBe(true);
    expect(isExpired(grp, 9)).toBe(false);
  });
});
