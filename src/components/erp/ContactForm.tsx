import { useState, type FormEvent } from "react";
import { submitContactMessage } from "@/lib/contact.functions";

export function ContactForm({ arabic }: { arabic: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const label = (en: string, ar: string) => (arabic ? ar : en);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setState("sending");
    try {
      const res = await submitContactMessage({
        data: {
          name: String(fd.get("name") ?? ""),
          email: String(fd.get("email") ?? ""),
          message: String(fd.get("message") ?? ""),
          website: String(fd.get("website") ?? ""),
          locale: arabic ? "ar" : "en",
        },
      });
      setState(res.ok ? "sent" : "failed");
    } catch {
      setState("failed");
    }
  }
  if (!open)
    return (
      <button type="button" className="underline" onClick={() => setOpen(true)}>
        {label("Send a message", "إرسال رسالة")}
      </button>
    );
  return (
    <form onSubmit={onSubmit} className="grid gap-2 text-start" dir={arabic ? "rtl" : "ltr"}>
      <input
        name="name"
        required
        minLength={2}
        maxLength={100}
        placeholder={label("Name", "الاسم")}
        className="rounded border bg-transparent px-2 py-1"
      />
      <input
        name="email"
        type="email"
        required
        maxLength={200}
        placeholder={label("Email", "البريد الإلكتروني")}
        className="rounded border bg-transparent px-2 py-1"
      />
      <textarea
        name="message"
        required
        minLength={5}
        maxLength={4000}
        placeholder={label("Message", "الرسالة")}
        className="rounded border bg-transparent px-2 py-1"
      />
      <input
        name="website"
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        aria-hidden="true"
      />
      <button type="submit" disabled={state === "sending"} className="underline">
        {state === "sending" ? label("Sending…", "جارٍ الإرسال…") : label("Send", "إرسال")}
      </button>
      {state === "sent" && <span>{label("Message sent.", "أُرسلت الرسالة.")}</span>}
      {state === "failed" && (
        <span>
          {label(
            "Sending failed; please email info@bmknexus.com.",
            "تعذر الإرسال؛ راسلنا على info@bmknexus.com.",
          )}
        </span>
      )}
    </form>
  );
}
