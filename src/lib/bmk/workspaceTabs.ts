/** Local screen state is scoped to the exact signed-in organization; never persisted. */
export type WorkspaceTabs = { active: string; open: string[] };
export const initialWorkspaceTabs = (): WorkspaceTabs => ({ active: "home", open: ["home"] });
export function openWorkspaceTab(
  state: WorkspaceTabs,
  id: string,
  allowed: readonly string[],
): WorkspaceTabs {
  if (id !== "home" && !allowed.includes(id)) return state;
  return { active: id, open: state.open.includes(id) ? state.open : [...state.open, id] };
}
export function closeWorkspaceTab(state: WorkspaceTabs, id: string): WorkspaceTabs {
  if (id === "home") return state;
  const index = state.open.indexOf(id);
  const open = state.open.filter((tab) => tab !== id);
  return {
    open,
    active: state.active === id ? (open[Math.max(0, index - 1)] ?? "home") : state.active,
  };
}
export function permittedWorkspaceTabs(
  state: WorkspaceTabs,
  allowed: readonly string[],
): WorkspaceTabs {
  const open = state.open.filter((id) => id === "home" || allowed.includes(id));
  return { open, active: open.includes(state.active) ? state.active : "home" };
}
