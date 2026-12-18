import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AREAS } from "@/lib/bmk/areas";
import { RPC_SIGNATURES } from "@/lib/bmk/contract";

// Executable RTM traceability (#302): every req -> SCR(area) -> RPC -> evidence
// link in docs/rtm/traceability.json must resolve against the real area ids,
// the live RPC contract, and files that exist in the repo. This runs in CI
// (vitest), so a broken link fails the required checks. A resolved link is
// NOT acceptance: RTM accepted stays as recorded in requirements.json (0/106).

const root = process.cwd();
type Link = {
  req: string;
  scr: string | null;
  rpc: string[];
  tests: string[];
  acceptance: string;
};
const trace = JSON.parse(
  readFileSync(join(root, "docs/rtm/traceability.json"), "utf8"),
) as {
  links: Link[];
};
const requirements = JSON.parse(
  readFileSync(join(root, "docs/rtm/requirements.json"), "utf8"),
) as {
  requirements: { id: string; accepted?: boolean }[];
};
const reqById = new Map(requirements.requirements.map((r) => [r.id, r]));
const areaIds = new Set(AREAS.map((a) => a.id));

describe("RTM traceability links (#302)", () => {
  it("links a substantial core set with no duplicates", () => {
    expect(trace.links.length).toBeGreaterThanOrEqual(44);
    expect(new Set(trace.links.map((l) => l.req)).size).toBe(
      trace.links.length,
    );
  });

  it("every link resolves: known requirement, real area, contract RPC, existing evidence", () => {
    for (const link of trace.links) {
      expect(reqById.has(link.req), `${link.req}: unknown requirement`).toBe(
        true,
      );
      if (link.scr !== null)
        expect(areaIds.has(link.scr), `${link.req}: SCR ${link.scr}`).toBe(
          true,
        );
      expect(link.rpc.length, `${link.req}: no RPC link`).toBeGreaterThan(0);
      for (const rpc of link.rpc)
        expect(
          (RPC_SIGNATURES as Record<string, unknown>)[rpc],
          `${link.req}: RPC ${rpc} absent from contract`,
        ).toBeDefined();
      expect(link.tests.length, `${link.req}: no evidence link`).toBeGreaterThan(
        0,
      );
      for (const path of link.tests)
        expect(
          existsSync(join(root, path)),
          `${link.req}: evidence missing ${path}`,
        ).toBe(true);
    }
  });

  it("never claims acceptance the register does not record", () => {
    for (const link of trace.links) {
      expect(["not_accepted", "accepted"]).toContain(link.acceptance);
      if (link.acceptance === "accepted")
        expect(reqById.get(link.req)?.accepted).toBe(true);
    }
    expect(requirements.requirements.filter((r) => r.accepted).length).toBe(0);
  });
});
