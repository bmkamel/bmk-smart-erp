import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UecoaManagement } from "@/components/erp/UecoaManagement";

const accounts = [
  { id: "parent", code: "110101000", name: "Cash", active: true, postable: false, depth: 4 },
  { id: "leaf", code: "110101001", name: "Cash one", active: true, postable: true, depth: 5 },
];

describe("UECOA management", () => {
  it("defaults to disabled without an approved transport", () => {
    render(<UecoaManagement accounts={accounts} arabic={false} />);
    expect(screen.getByRole("button", { name: "Apply operation" })).toBeDisabled();
  });

  it("creates using selected parent and bilingual names, never a manual code", async () => {
    const execute = vi.fn().mockResolvedValue({ code: "110101002" });
    render(<UecoaManagement accounts={accounts} arabic={false} execute={execute} />);
    expect(screen.queryByRole("option", { name: /110101001/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Parent group"), { target: { value: "parent" } });
    fireEvent.change(screen.getByLabelText("Arabic name"), { target: { value: "نقدية" } });
    fireEvent.change(screen.getByLabelText("English name"), { target: { value: "Cash two" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply operation" }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith({
        operation: "create",
        payload: { parent_id: "parent", name_ar: "نقدية", name_en: "Cash two", postable: true },
      }),
    );
    expect(await screen.findByText("Created account: 110101002")).toBeInTheDocument();
  });
});

it("limits the production form to level-five posting creation and rename", async () => {
  const execute = vi.fn().mockResolvedValue({ code: "110101002" });
  render(
    <UecoaManagement
      accounts={[
        ...accounts,
        {
          id: "higher",
          code: "110100000",
          name: "Higher",
          active: true,
          postable: false,
          depth: 3,
        },
      ]}
      arabic={false}
      execute={execute}
      leafCreationOnly
      limitedOperations
    />,
  );
  expect(screen.queryByRole("option", { name: /Higher/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "Change activity" })).not.toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "Check deletion status" })).not.toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Parent group"), { target: { value: "parent" } });
  fireEvent.change(screen.getByLabelText("Arabic name"), { target: { value: "نقدية" } });
  fireEvent.change(screen.getByLabelText("English name"), { target: { value: "Cash two" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply operation" }));
  await waitFor(() =>
    expect(execute).toHaveBeenCalledWith({
      operation: "create",
      payload: { parent_id: "parent", name_ar: "نقدية", name_en: "Cash two", postable: true },
    }),
  );
});
