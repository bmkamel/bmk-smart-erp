import { describe, expect, it } from "vitest";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";
import { RPC_SIGNATURES } from "@/lib/bmk/contract";
import { coerceArg, scopedArgs } from "@/lib/bmk/rpc";

describe("module areas", () => {
  it("hide areas whose module is not enabled", () => {
    const ids = visibleAreas(["gl"]).map((a) => a.module);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((m) => m === "gl")).toBe(true);
    expect(visibleAreas(null)).toEqual([]);
  });
  it("only reference RPCs in the live contract", () => {
    for (const a of AREAS)
      for (const r of [...a.views, ...a.actions]) expect(RPC_SIGNATURES[r]).toBeDefined();
  });
  it("fills scope arguments from the active scope", () => {
    const args = scopedArgs(
      "bmk_approve_po",
      { tenant_id: "T", company_id: "C", branch_id: "B" },
      { p_po: "P" },
    );
    expect(args).toEqual({ t: "T", c: "C", b: "B", p_po: "P" });
  });
  it("coerces form values to argument types", () => {
    expect(coerceArg("integer", "12")).toBe(12);
    expect(coerceArg("numeric", "10.50")).toBe("10.50");
    expect(coerceArg("bigint", "9007199254740993")).toBe("9007199254740993");
    expect(coerceArg("text[]", "gl, ar")).toEqual(["gl", "ar"]);
    expect(coerceArg("uuid", "")).toBeNull();
  });
  it("rejects malformed and out-of-range numeric inputs before RPC transport", () => {
    for (const value of ["1e3", "1.2.3", "Infinity"]) {
      expect(() => coerceArg("numeric", value)).toThrow();
    }
    expect(() => coerceArg("integer", "2147483648")).toThrow();
    expect(() => coerceArg("integer", "9007199254740993")).toThrow();
    expect(() => coerceArg("bigint", "9223372036854775808")).toThrow();
    expect(() => coerceArg("boolean", "maybe")).toThrow();
  });
});
