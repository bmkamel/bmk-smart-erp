import { describe, expect, it } from "vitest";
import {
  implementationEvidenceIds,
  implementationRoleIds,
  implementationTasks,
} from "@/lib/bmk/implementationTasks";

describe("implementation task plan", () => {
  it("keeps every task dependency available before the task that depends on it", () => {
    const taskPositions = new Map<string, number>(
      implementationTasks.map((task, index) => [task.id, index]),
    );
    const evidenceIds = new Set<string>(implementationEvidenceIds);

    expect(taskPositions.size).toBe(implementationTasks.length);
    for (const [index, task] of implementationTasks.entries()) {
      expect(task.dependencies.length).toBeGreaterThan(0);
      expect(task.suggestedRoles.length).toBeGreaterThan(0);
      for (const dependency of task.dependencies) {
        const prerequisitePosition = taskPositions.get(dependency);
        if (prerequisitePosition === undefined) {
          expect(evidenceIds.has(dependency)).toBe(true);
        } else {
          expect(prerequisitePosition).toBeLessThan(index);
        }
      }
      for (const role of task.suggestedRoles) {
        expect(implementationRoleIds).toContain(role);
      }
    }
  });
});
