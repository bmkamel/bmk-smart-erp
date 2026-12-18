// Account security: TOTP MFA enrollment for the signed-in user.
//
// This closes the missing half of AI_STATE next-task #3: the fail-closed
// gate existed (src/lib/security/admin-mfa.ts) but no user could enroll, so
// enforcement could never be switched on safely. Enrollment here uses the
// live session token over GoTrue REST (see mfa-rest.ts for why not
// supabase.auth.mfa). Honest state shown to the user: a verified factor is
// challenged at every sign-in; requiring enrollment for admins who have no
// factor yet stays behind the enforcement flag (see docs/AI_STATE.md).
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  MfaRestError,
  mfaClientForToken,
  tokenAssuranceLevel,
  type MfaEnrollment,
  type MfaFactorInfo,
  type MfaRestClient,
} from "@/lib/security/mfa-rest";

type Props = {
  arabic: boolean;
  token: string;
  /** Injectable for tests; defaults to the REST client for the session. */
  client?: MfaRestClient;
};

export function AdminMfaEnrollment({ arabic, token, client }: Props) {
  const l = (en: string, ar: string) => (arabic ? ar : en);
  const mfaRef = useRef<MfaRestClient | null>(null);
  if (mfaRef.current === null) mfaRef.current = client ?? mfaClientForToken(token);
  const mfa = mfaRef.current;

  const [factors, setFactors] = useState<MfaFactorInfo[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const aal = tokenAssuranceLevel(token);

  const reload = useCallback(async () => {
    try {
      setFactors(await mfa.listFactors());
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [mfa]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const verified = (factors ?? []).filter((f) => f.status === "verified");

  async function run(action: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
      setMessage(success);
    } catch (err) {
      setMessage(
        err instanceof MfaRestError && err.denied
          ? l(
              "Session expired or access denied. Sign in again and retry.",
              "انتهت الجلسة أو رُفض الوصول. سجّل الدخول مجدداً ثم أعد المحاولة.",
            )
          : l(
              "The operation failed. Check the code and try again.",
              "تعذّرت العملية. تحقّق من الرمز ثم أعد المحاولة.",
            ),
      );
    } finally {
      setBusy(false);
    }
  }

  function startEnrollment() {
    void run(async () => {
      // Clear stale unverified factors first so repeated attempts do not
      // accumulate dead enrollments on the account.
      for (const stale of (factors ?? []).filter((f) => f.status !== "verified")) {
        await mfa.unenroll(stale.id).catch(() => undefined);
      }
      setEnrollment(await mfa.enroll());
      setCode("");
    }, "");
  }

  function confirmEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enrollment) return;
    void run(
      async () => {
        await mfa.verifyCode(enrollment.factorId, code);
        setEnrollment(null);
        setCode("");
        await reload();
      },
      l("Authenticator app verified and active.", "تم التحقق من تطبيق المصادقة وتفعيله."),
    );
  }

  function removeFactor(factorId: string) {
    void run(
      async () => {
        await mfa.unenroll(factorId);
        setConfirmRemoveId(null);
        await reload();
      },
      l("Authenticator removed.", "تمت إزالة وسيلة المصادقة."),
    );
  }

  return (
    <section
      className="grid gap-3 rounded-lg border bg-card p-4"
      aria-label={l("Account security", "أمان الحساب")}
    >
      <h3 className="font-semibold">
        {l("Two-factor authentication (authenticator app)", "المصادقة الثنائية (تطبيق المصادقة)")}
      </h3>
      <p className="text-sm text-muted-foreground">
        {l(
          "Once your authenticator app is verified, its 6-digit code will be required at every sign-in. Administrators without a verified factor will be required to enroll when enforcement is enabled.",
          "بعد التحقق من تطبيق المصادقة، سيُطلب رمزه المكوّن من ستة أرقام عند كل تسجيل دخول. وسيُطلب من المسؤولين الذين لا يملكون عاملاً موثّقاً إتمام التسجيل عند تفعيل الإلزام.",
        )}
      </p>
      {aal && (
        <p className="text-sm">
          {l("Current session assurance level:", "مستوى تأكيد الجلسة الحالية:")}{" "}
          <bdi dir="ltr">{aal.toUpperCase()}</bdi>
        </p>
      )}

      {factors === null && !loadError && (
        <p className="text-sm">{l("Loading authenticators…", "جارٍ تحميل وسائل المصادقة…")}</p>
      )}
      {loadError && (
        <div className="grid gap-2">
          <p className="text-sm">
            {l("Could not load your authenticators.", "تعذّر تحميل وسائل المصادقة الخاصة بحسابك.")}
          </p>
          <Button type="button" variant="outline" onClick={() => void reload()}>
            {l("Retry", "إعادة المحاولة")}
          </Button>
        </div>
      )}

      {verified.length > 0 && (
        <ul className="grid gap-2">
          {verified.map((factor) => (
            <li
              key={factor.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
            >
              <span>
                {factor.friendlyName ?? l("Authenticator app", "تطبيق المصادقة")} —{" "}
                {l("verified", "موثّق")}
              </span>
              {confirmRemoveId === factor.id ? (
                <span className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => removeFactor(factor.id)}
                  >
                    {l("Confirm removal", "تأكيد الإزالة")}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setConfirmRemoveId(null)}>
                    {l("Cancel", "إلغاء")}
                  </Button>
                </span>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setConfirmRemoveId(factor.id)}
                >
                  {l("Remove", "إزالة")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {factors !== null && !enrollment && (
        <div>
          <Button type="button" disabled={busy} onClick={startEnrollment}>
            {verified.length > 0
              ? l("Add another authenticator", "إضافة وسيلة مصادقة أخرى")
              : l("Set up authenticator app", "إعداد تطبيق المصادقة")}
          </Button>
        </div>
      )}

      {enrollment && (
        <form className="grid gap-3" onSubmit={confirmEnrollment}>
          <p className="text-sm">
            {l(
              "Scan this code with your authenticator app, or enter the setup key manually, then type the 6-digit code it shows.",
              "امسح هذا الرمز بتطبيق المصادقة، أو أدخل مفتاح الإعداد يدوياً، ثم اكتب الرمز المكوّن من ٦ أرقام الذي يعرضه التطبيق.",
            )}
          </p>
          <img
            src={enrollment.qrCode}
            alt={l("Authenticator setup QR code", "رمز إعداد تطبيق المصادقة")}
            width={176}
            height={176}
            className="rounded-md border bg-white p-2"
          />
          <p className="text-sm">
            {l("Setup key:", "مفتاح الإعداد:")}{" "}
            <bdi dir="ltr" className="font-mono break-all">
              {enrollment.secret}
            </bdi>
          </p>
          <label className="grid gap-1 text-sm">
            {l("6-digit code", "الرمز المكوّن من ٦ أرقام")}
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || code.length !== 6}>
              {l("Verify and activate", "التحقق والتفعيل")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setEnrollment(null);
                setCode("");
              }}
            >
              {l("Cancel setup", "إلغاء الإعداد")}
            </Button>
          </div>
        </form>
      )}

      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
