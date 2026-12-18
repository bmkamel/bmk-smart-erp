// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { MfaChallengeCard } from "@/components/erp/MfaChallengeCard";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test("submits a valid 6-digit code and strips non-digits while typing", () => {
  const onSubmit = vi.fn();
  render(
    <MfaChallengeCard
      arabic={false}
      busy={false}
      failed={false}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
    />,
  );
  const input = screen.getByLabelText("6-digit code");
  fireEvent.change(input, { target: { value: "12a34 56" } });
  expect((input as HTMLInputElement).value).toBe("123456");
  fireEvent.click(screen.getByRole("button", { name: "Verify" }));
  expect(onSubmit).toHaveBeenCalledWith("123456");
});

test("malformed code is refused locally without submitting (Arabic)", () => {
  const onSubmit = vi.fn();
  render(
    <MfaChallengeCard arabic busy={false} failed={false} onSubmit={onSubmit} onCancel={vi.fn()} />,
  );
  fireEvent.change(screen.getByLabelText("الرمز المكوّن من ستة أرقام"), {
    target: { value: "123" },
  });
  fireEvent.click(screen.getByRole("button", { name: "التحقق" }));
  expect(onSubmit).not.toHaveBeenCalled();
  expect(screen.getByText("يجب أن يتكوّن الرمز من ستة أرقام بالضبط.")).toBeTruthy();
});

test("failed verification and cancel are surfaced", () => {
  const onCancel = vi.fn();
  render(
    <MfaChallengeCard
      arabic={false}
      busy={false}
      failed
      onSubmit={vi.fn()}
      onCancel={onCancel}
    />,
  );
  expect(screen.getByText(/could not be verified/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel sign-in" }));
  expect(onCancel).toHaveBeenCalledTimes(1);
});
