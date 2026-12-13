import { describe, expect, it } from "vitest";
import {
  closeWorkspaceTab,
  initialWorkspaceTabs,
  openWorkspaceTab,
  permittedWorkspaceTabs,
} from "@/lib/bmk/workspaceTabs";

describe("live workspace tabs", () => {
  it("opens only authorized destinations", () => {
    const state = initialWorkspaceTabs();
    expect(openWorkspaceTab(state, "area:inventory", ["journal"])).toBe(state);
    expect(openWorkspaceTab(state, "journal", ["journal"])).toEqual({
      active: "journal",
      open: ["home", "journal"],
    });
  });
  it("keeps existing screens when switching without duplicate panels", () => {
    const first = openWorkspaceTab(initialWorkspaceTabs(), "journal", ["journal", "ar"]);
    const second = openWorkspaceTab(first, "ar", ["journal", "ar"]);
    expect(openWorkspaceTab(second, "journal", ["journal", "ar"])).toEqual({
      active: "journal",
      open: ["home", "journal", "ar"],
    });
  });
  it("closes the active screen and selects the adjacent screen", () => {
    expect(closeWorkspaceTab({ active: "ar", open: ["home", "journal", "ar"] }, "ar")).toEqual({
      active: "journal",
      open: ["home", "journal"],
    });
  });
  it("never closes the command center", () => {
    expect(closeWorkspaceTab(initialWorkspaceTabs(), "home")).toEqual(initialWorkspaceTabs());
  });
  it("removes revoked screens and resets their active selection", () => {
    expect(
      permittedWorkspaceTabs({ active: "ar", open: ["home", "journal", "ar"] }, ["journal"]),
    ).toEqual({ active: "home", open: ["home", "journal"] });
  });
});
