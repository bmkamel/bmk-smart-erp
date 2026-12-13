import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ManagedAccount = {
  id: string;
  code: string;
  name: string;
  active: boolean;
  postable: boolean;
  depth: number;
};

export type ManagementRequest =
  | {
      operation: "create";
      payload: { parent_id: string; name_ar: string; name_en: string; postable: boolean };
    }
  | { operation: "rename"; payload: { account_id: string; name_ar: string; name_en: string } }
  | { operation: "set_active"; payload: { account_id: string; active: boolean } }
  | { operation: "delete_status"; payload: { account_id: string } };

// An approved transport must be supplied explicitly. No production RPC fallback.
export function UecoaManagement({
  accounts,
  arabic,
  execute,
  leafCreationOnly = false,
  limitedOperations = false,
}: {
  accounts: readonly ManagedAccount[];
  arabic: boolean;
  execute?: (request: ManagementRequest) => Promise<unknown>;
  leafCreationOnly?: boolean;
  limitedOperations?: boolean;
}) {
  const [operation, setOperation] = useState<ManagementRequest["operation"]>("create");
  const [selected, setSelected] = useState("");
  const [ar, setAr] = useState("");
  const [en, setEn] = useState("");
  const [postable, setPostable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const label = (english: string, arabicText: string) => (arabic ? arabicText : english);
  const options =
    operation === "create"
      ? accounts.filter(
          (account) =>
            account.active &&
            !account.postable &&
            (leafCreationOnly ? account.depth === 4 : account.depth < 5),
        )
      : accounts;
  const account = options.find((item) => item.id === selected);
  const needsNames = operation === "create" || operation === "rename";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !execute ||
      !account ||
      busy ||
      (needsNames && (!ar.trim() || !en.trim() || ar.trim().length > 160 || en.trim().length > 160))
    )
      return;
    let request: ManagementRequest;
    if (operation === "create")
      request = {
        operation,
        payload: {
          parent_id: account.id,
          name_ar: ar.trim(),
          name_en: en.trim(),
          postable: leafCreationOnly || postable,
        },
      };
    else if (operation === "rename")
      request = {
        operation,
        payload: { account_id: account.id, name_ar: ar.trim(), name_en: en.trim() },
      };
    else if (operation === "set_active")
      request = { operation, payload: { account_id: account.id, active: !account.active } };
    else request = { operation, payload: { account_id: account.id } };
    setBusy(true);
    setMessage("");
    try {
      const response = await execute(request);
      if (request.operation === "delete_status") {
        // The current candidate cannot authorize physical deletion.
        setMessage(
          label(
            "Physical deletion is unavailable pending certified historical coverage.",
            "الحذف الفعلي غير متاح حتى اعتماد تغطية الاستخدام التاريخي.",
          ),
        );
      } else if (request.operation === "create") {
        const code =
          typeof response === "object" && response !== null && "code" in response
            ? response.code
            : null;
        if (typeof code !== "string" || !/^[0-9]{9}$/.test(code))
          throw new Error("Invalid creation response");
        setMessage(label("Created account: ", "تم إنشاء الحساب: ") + code);
      } else {
        if (
          typeof response !== "object" ||
          response === null ||
          !("ok" in response) ||
          response.ok !== true
        )
          throw new Error("Invalid management response");
        setMessage(label("Operation completed.", "تمت العملية."));
      }
      setAr("");
      setEn("");
    } catch {
      setMessage(
        label(
          "The operation could not be confirmed. Refresh the chart before retrying.",
          "تعذر تأكيد العملية. حدّث دليل الحسابات قبل إعادة المحاولة.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="grid gap-3 rounded border p-3"
      dir={arabic ? "rtl" : "ltr"}
    >
      <h5 className="font-semibold">{label("Account management", "إدارة الحسابات")}</h5>
      {!execute && (
        <p role="status">
          {label(
            "Management is disabled until the server API is approved.",
            "إدارة الحسابات متوقفة حتى اعتماد واجهة الخادم.",
          )}
        </p>
      )}
      <fieldset disabled={!execute || busy} className="grid gap-3">
        <label className="grid gap-1">
          {label("Operation", "العملية")}
          <select
            className="rounded border bg-card p-2"
            value={operation}
            onChange={(event) => {
              setOperation(event.target.value as ManagementRequest["operation"]);
              setSelected("");
              setAr("");
              setEn("");
              setMessage("");
            }}
          >
            <option value="create">{label("Create account", "إنشاء حساب")}</option>
            <option value="rename">{label("Rename account", "تعديل الاسم")}</option>
            {!limitedOperations && (
              <>
                <option value="set_active">{label("Change activity", "تغيير حالة النشاط")}</option>
                <option value="delete_status">
                  {label("Check deletion status", "فحص حالة الحذف")}
                </option>
              </>
            )}
          </select>
        </label>
        <label className="grid gap-1">
          {operation === "create"
            ? label("Parent group", "المجموعة الأب")
            : label("Selected account", "الحساب المحدد")}
          <select
            required
            className="rounded border bg-card p-2"
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
          >
            <option value="">{label("Select account", "اختر الحساب")}</option>
            {options.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code} — {item.name}
              </option>
            ))}
          </select>
        </label>
        {needsNames && (
          <>
            <label className="grid gap-1">
              {label("Arabic name", "الاسم العربي")}
              <Input
                dir="rtl"
                required
                maxLength={160}
                value={ar}
                onChange={(event) => setAr(event.target.value)}
              />
            </label>
            <label className="grid gap-1">
              {label("English name", "الاسم الإنجليزي")}
              <Input
                dir="ltr"
                required
                maxLength={160}
                value={en}
                onChange={(event) => setEn(event.target.value)}
              />
            </label>
          </>
        )}
        {operation === "create" && (
          <>
            <p className="text-sm">
              {label(
                "Code generated by the server from the selected group.",
                "يولّد الخادم الكود تلقائياً وفق المجموعة المحددة.",
              )}
            </p>
            {!leafCreationOnly && (
              <label className="flex gap-2">
                <input
                  type="checkbox"
                  checked={postable}
                  onChange={(event) => setPostable(event.target.checked)}
                />
                {label("Postable account", "حساب قابل للترحيل")}
              </label>
            )}
          </>
        )}
        {operation === "set_active" && account && (
          <p>
            {account.active
              ? label("Deactivate selected account", "إيقاف الحساب المحدد")
              : label("Reactivate selected account", "إعادة تفعيل الحساب المحدد")}
          </p>
        )}
        <Button type="submit" disabled={!execute || busy || !account}>
          {label("Apply operation", "تنفيذ العملية")}
        </Button>
      </fieldset>
      {message && (
        <p role="status" className="break-words">
          {message}
        </p>
      )}
    </form>
  );
}
