import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { inspectUecoaJson } from "@/lib/bmk/uecoaJson";

describe("recovered UECOA V1.1 reference", () => {
  it("validates the complete preserved reference and keeps legacy hierarchy explicit", () => {
    const source = readFileSync("data/finance/BMK_NEXUS_UECOA_V1.1.json", "utf8");
    const result = inspectUecoaJson(source);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(396);
    expect(result.rows.filter((row) => row.is_postable)).toHaveLength(262);
    expect(result.rows.find((row) => row.code === "710000000")?.parent_code).toBe("400000000");
    expect(result.readyForImport).toBe(false);
  });
});
