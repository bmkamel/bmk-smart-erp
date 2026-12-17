export const CONTACT_EMAIL = "info@bmknexus.com";
export interface ContactMessage {
  name: string;
  email: string;
  message: string;
  locale: "ar" | "en";
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function contactEmailConfig(env: Record<string, string | undefined>) {
  return {
    enabled: Boolean(env["RESEND_API_KEY"]?.trim()),
    to: env["CONTACT_NOTIFY_EMAIL"]?.trim() || CONTACT_EMAIL,
    from: env["RESEND_FROM_EMAIL"]?.trim() || "BMK Nexus <info@bmknexus.com>",
  };
}
export async function sendContactEmail(
  data: ContactMessage,
  env: Record<string, string | undefined> = process.env,
  fetchFn: typeof fetch = fetch,
) {
  const cfg = contactEmailConfig(env);
  if (!cfg.enabled) return { ok: false as const, error: "missing_resend_api_key" };
  const ar = data.locale === "ar";
  const res = await fetchFn("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env["RESEND_API_KEY"]}`,
    },
    body: JSON.stringify({
      from: cfg.from,
      to: [cfg.to],
      reply_to: data.email,
      subject: ar ? `رسالة تواصل جديدة من ${data.name}` : `New contact message from ${data.name}`,
      html: `<div style="font-family:Arial,sans-serif;direction:${ar ? "rtl" : "ltr"}"><p><strong>${ar ? "الاسم" : "Name"}:</strong> ${esc(data.name)}</p><p><strong>${ar ? "البريد" : "Email"}:</strong> ${esc(data.email)}</p><hr/><p style="white-space:pre-wrap">${esc(data.message)}</p></div>`,
      text: `${data.name} <${data.email}>\n\n${data.message}`,
    }),
  });
  if (!res.ok) return { ok: false as const, error: `resend_http_${res.status}` };
  const body = (await res.json().catch(() => ({}))) as { id?: string };
  return { ok: true as const, id: body.id ?? null };
}
