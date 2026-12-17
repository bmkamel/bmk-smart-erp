import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FinancialCore } from "@/components/erp/FinancialCore";

describe("FinancialCore exact decimal input", () => {
  it("preserves and renders a large exact amount without converting it to Number", () => {
    const { container } = render(<FinancialCore lang="en" scopeKey="tenant-a-company-a" />);

    fireEvent.change(screen.getByRole("combobox", { name: /1$/ }), { target: { value: "1100" } });
    fireEvent.change(screen.getByRole("combobox", { name: /2$/ }), { target: { value: "4100" } });
    const debit = screen.getByRole("textbox", { name: "Debit 1" }) as HTMLInputElement;
    const credit = screen.getByRole("textbox", { name: "Credit 2" }) as HTMLInputElement;
    expect(debit.type).toBe("text");
    expect(credit.type).toBe("text");

    fireEvent.change(debit, { target: { value: "90071992547409.91" } });
    fireEvent.change(credit, { target: { value: "90071992547409.91" } });
    expect(debit.value).toBe("90071992547409.91");
    expect(credit.value).toBe("90071992547409.91");

    fireEvent.click(screen.getByRole("button", { name: "Post entry" }));

    expect(container.querySelector("li bdi")?.textContent).toContain("JE-0005");
    expect(screen.getAllByText("90,071,992,547,409.91")).toHaveLength(2);
    expect(debit.value).toBe("");
    expect(
      screen.getAllByText("90,071,992,547,409.91").every((value) => value.tagName === "BDI"),
    ).toBe(true);
  });

  it("rejects malformed precision and keeps Arabic labels", () => {
    render(<FinancialCore lang="ar" scopeKey="tenant-a-company-a" />);

    fireEvent.change(screen.getByRole("combobox", { name: /1$/ }), { target: { value: "1100" } });
    fireEvent.change(screen.getByRole("combobox", { name: /2$/ }), { target: { value: "4100" } });
    const debit = screen.getByRole("textbox", { name: "مدين 1" });
    const credit = screen.getByRole("textbox", { name: "دائن 2" });
    fireEvent.change(debit, { target: { value: "1.005" } });
    fireEvent.change(credit, { target: { value: "1.005" } });
    fireEvent.click(screen.getByRole("button", { name: "ترحيل القيد" }));

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByText(/JE-0005/)).toBeNull();
  });
});
