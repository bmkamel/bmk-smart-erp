// Sign-in TOTP challenge card (AI_STATE next-task #3, challenge half).
//
// Rendered by ManagedWorkspace after password/OAuth sign-in when the account
// has a verified authenticator factor and the issued token is below AAL2.
// The session does not open until the code verifies; cancelling signs the
// half-open session out. Bilingual formal Arabic/English, RTL-safe: the
// code field itself is always LTR.
import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  arabic: boolean;
  busy: boolean;
  /** True after a failed verification attempt. */
  failed: boolean;
  onSubmit: (code: string) => void;
  onCancel: () => void;
};

export function MfaChallengeCard({ arabic, busy, failed, onSubmit, onCancel }: Props) {
  const label = (en: string, ar: string) => (arabic ? ar : en);
  const [code, setCode] = useState("");
  const [malformed, setMalformed] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmed = code.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      setMalformed(true);
      return;
    }
    setMalformed(false);
    onSubmit(trimmed);
  }

  return (
    <form
      onSubmit={submit}
      className="bmk-access-card nexus-login-card mx-auto grid w-full gap-4 rounded-lg border bg-card p-6 sm:p-8"
    >
      <h2 className="text-xl font-semibold">
        {label("Two-factor authentication", "المصادقة الثنائية")}
      </h2>
      <p className="nexus-login-subtitle">
        {label(
          "Enter the 6-digit code from your authenticator app to complete sign-in.",
          "أدخل الرمز المكوّن من ستة أرقام من تطبيق المصادقة لإتمام تسجيل الدخول.",
        )}
      </p>
      <label className="nexus-field">
        <ShieldCheck aria-hidden="true" className="nexus-field-icon" />
        <span>{label("6-digit code", "الرمز المكوّن من ستة أرقام")}</span>
        <Input
          name="mfa-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          dir="ltr"
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
        />
      </label>
      {malformed && (
        <p role="alert">
          {label(
            "The code must be exactly 6 digits.",
            "يجب أن يتكوّن الرمز من ستة أرقام بالضبط.",
          )}
        </p>
      )}
      {failed && !malformed && (
        <p role="alert">
          {label(
            "The code could not be verified. Check the code and try again.",
            "تعذّر التحقق من الرمز. تحقّق من الرمز ثم أعد المحاولة.",
          )}
        </p>
      )}
      <Button variant="gold" className="nexus-signin-button h-11" disabled={busy}>
        {busy
          ? label("Please wait…", "يرجى الانتظار…")
          : label("Verify", "التحقق")}
      </Button>
      <Button type="button" variant="link" disabled={busy} onClick={onCancel}>
        {label("Cancel sign-in", "إلغاء تسجيل الدخول")}
      </Button>
    </form>
  );
}
