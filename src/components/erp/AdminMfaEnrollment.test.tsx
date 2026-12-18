// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AdminMfaEnrollment } from "@/components/erp/AdminMfaEnrollment";
import type { MfaRestClient } from "@/lib/security/mfa-rest";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function fakeClient(overrides: Partial<MfaRestClient> = {}): MfaRestClient {
  return {
    listFactors: vi.fn(async () => []),
    enroll: vi.fn(async () => ({
      factorId: "f9",
      qrCode: "data:image/svg+xml;utf-8,<svg/>",
      secret: "SECRETKEY",
      uri: "otpauth://totp/x",
    })),
    verifyCode: vi.fn(async () => undefined),
    unenroll: vi.fn(async () => undefined),
    ...overrides,
  };
}

test("enroll flow: QR + setup key shown, 6-digit code verifies and activates", async () => {
  const client = fakeClient({
    listFactors: vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValue([
        {
          id: "f9",
          factorType: "totp",
          status: "verified",
          friendlyName: "Nexus Cloud ERP",
          createdAt: null,
        },
      ]),
  });
  render(<AdminMfaEnrollment arabic={false} token="t" client={client} />);
  fireEvent.click(await screen.findByRole("button", { name: "Set up authenticator app" }));
  expect(await screen.findByAltText("Authenticator setup QR code")).toBeTruthy();
  expect(screen.getByText("SECRETKEY")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify and activate" }));
  await waitFor(() =>
    expect(screen.getByText("Authenticator app verified and active.")).toBeTruthy(),
  );
  expect(client.verifyCode).toHaveBeenCalledWith("f9", "123456");
  expect(screen.queryByText("SECRETKEY")).toBeNull();
});

test("wrong code keeps setup open and reports failure without activating", async () => {
  const client = fakeClient({
    verifyCode: vi.fn(async () => {
      throw new Error("invalid");
    }),
  });
  render(<AdminMfaEnrollment arabic={false} token="t" client={client} />);
  fireEvent.click(await screen.findByRole("button", { name: "Set up authenticator app" }));
  fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "000000" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify and activate" }));
  await waitFor(() => expect(screen.getByText(/The operation failed/)).toBeTruthy());
  expect(screen.getByAltText("Authenticator setup QR code")).toBeTruthy();
});

test("verified factor removal needs explicit confirmation (Arabic)", async () => {
  const client = fakeClient({
    listFactors: vi.fn(async () => [
      {
        id: "f1",
        factorType: "totp",
        status: "verified",
        friendlyName: "هاتفي",
        createdAt: null,
      },
    ]),
  });
  render(<AdminMfaEnrollment arabic token="t" client={client} />);
  fireEvent.click(await screen.findByRole("button", { name: "إزالة" }));
  expect(client.unenroll).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "تأكيد الإزالة" }));
  await waitFor(() => expect(client.unenroll).toHaveBeenCalledWith("f1"));
});

test("load failure offers retry instead of a dead section", async () => {
  const client = fakeClient({
    listFactors: vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue([]),
  });
  render(<AdminMfaEnrollment arabic={false} token="t" client={client} />);
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("button", { name: "Set up authenticator app" })).toBeTruthy();
});
