import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { assessSetup, type SetupDraft } from "@/lib/bmk/setupDraft";
import { callRpc } from "@/lib/bmk/rpc";
import {
  localizedTrialModuleName,
  parseTrialSignupReferenceLists,
  type TrialSignupReferenceLists,
} from "@/lib/bmk/trialSignup";

const profile = {
  express: ["Express · core first", "سريع · الأساسيات أولًا"],
  professional: ["Professional · staged setup", "احترافي · إعداد على مراحل"],
  enterprise: ["Enterprise · pilot first", "مؤسسي · تشغيل تجريبي أولًا"],
};
const structure = {
  company: ["One company", "شركة واحدة"],
  branches: ["Company and branches", "شركة وفروع"],
  group: ["Group, companies and branches", "مجموعة وشركات وفروع"],
};
const industry = {
  services: ["Services", "خدمات"],
  trade: ["Trade", "تجارة"],
  manufacturing: ["Manufacturing", "تصنيع"],
  other: ["Other", "أخرى"],
};
const size = {
  small: ["Small", "صغيرة"],
  medium: ["Medium", "متوسطة"],
  large: ["Large", "كبيرة"],
};
const accounting = {
  existing: ["Review existing chart", "مراجعة دليل الحسابات الحالي"],
  new: ["Plan a new chart", "التخطيط لدليل حسابات جديد"],
  deferred: ["Defer general ledger", "تأجيل دفتر الأستاذ العام"],
};
const migration = {
  none: ["No data migration planned", "لا ترحيل بيانات في الخطة"],
  opening: ["Opening balances only", "الأرصدة الافتتاحية فقط"],
  history: ["Historical data", "البيانات التاريخية"],
};
const initial: SetupDraft = {
  profile: "express",
  structure: "company",
  industry: "services",
  size: "small",
  country: "",
  currency: "",
  accounting: "existing",
  migration: "none",
  modules: [],
};

export function EnterpriseSetupAssistant({ token, arabic }: { token: string; arabic: boolean }) {
  const [catalog, setCatalog] = useState<TrialSignupReferenceLists | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState<SetupDraft>(initial);
  const [review, setReview] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const step = useRef<HTMLHeadingElement>(null);
  const focusStep = useRef(false);
  const l = (en: string, ar: string) => (arabic ? ar : en);
  const choice = (pair: string[]) => pair[arabic ? 1 : 0];
  useEffect(() => {
    if (!focusStep.current) return;
    focusStep.current = false;
    step.current?.focus();
  }, [review]);
  useEffect(() => {
    const controller = new AbortController();
    void callRpc("bmk_reference_lists", {}, token, controller.signal)
      .then((value) => {
        const lists = parseTrialSignupReferenceLists(value);
        if (!lists.countries.length || !lists.currencies.length || !lists.modules.length) {
          throw new Error("Empty catalog");
        }
        if (!controller.signal.aborted) setCatalog(lists);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [token, retry]);

  const set = <K extends keyof SetupDraft>(key: K, value: SetupDraft[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const names = new Map(
    catalog?.modules.map((module) => [
      module.code,
      localizedTrialModuleName(module.code, module.name, arabic),
    ]),
  );
  const assessment = assessSetup(draft, {
    countries: new Set(catalog?.countries.map((country) => country.code)),
    currencies: new Set(catalog?.currencies.map((currency) => currency.code)),
    modules: new Set(names.keys()),
  });
  const options = <
    K extends "profile" | "structure" | "industry" | "size" | "accounting" | "migration",
  >(
    key: K,
    title: string,
    values: Record<SetupDraft[K], string[]>,
  ) => (
    <label className="grid min-w-0 gap-1 text-sm">
      {title}
      <select
        className="min-h-11 w-full rounded-md border bg-background px-2"
        value={draft[key]}
        onChange={(event) => set(key, event.target.value as SetupDraft[K])}
      >
        {(Object.keys(values) as SetupDraft[K][]).map((value) => (
          <option key={value} value={value}>
            {choice(values[value])}
          </option>
        ))}
      </select>
    </label>
  );
  function enterReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAttempted(true);
    if (!assessment.valid) return;
    focusStep.current = true;
    setReview(true);
  }

  return (
    <section
      aria-labelledby="setup-assistant-title"
      className="grid min-w-0 gap-4 rounded-lg border bg-card p-4"
    >
      <div className="space-y-1">
        <h3 id="setup-assistant-title" className="font-semibold">
          {l("Enterprise Setup Assistant", "مساعد إعداد المؤسسة")}
        </h3>
        <p className="text-sm text-muted-foreground">
          {l(
            "A planning draft for this workspace only. Closing it or changing scope clears it. Nothing is saved or applied.",
            "هذه مسودة تخطيط خاصة بمساحة العمل الحالية. تُحذف عند إغلاقها أو تغيير النطاق. لا تُحفظ التعديلات ولا تُطبّق.",
          )}
        </p>
      </div>
      {!catalog ? (
        <div role="status" className="space-y-2 text-sm">
          <p>
            {failed
              ? l("Setup catalog could not be verified.", "تعذّر التحقق من كتالوج الإعداد.")
              : l("Loading setup catalog…", "جارٍ تحميل كتالوج الإعداد…")}
          </p>
          {failed && (
            <Button
              variant="outline"
              onClick={() => {
                setFailed(false);
                setRetry((n) => n + 1);
              }}
            >
              {l("Retry", "إعادة المحاولة")}
            </Button>
          )}
        </div>
      ) : review ? (
        <div className="grid min-w-0 gap-3 text-sm">
          <h4 ref={step} tabIndex={-1} className="font-semibold">
            {l("2 of 2 · Approval preview", "٢ من ٢ · معاينة قبل الاعتماد")}
          </h4>
          <p>
            {l(
              "This is a proposal, not approval or evidence of readiness.",
              "هذا مقترح، وليس اعتماداً أو دليلاً على الجاهزية.",
            )}
          </p>
          <ul className="grid gap-1 break-words">
            {[
              profile[draft.profile],
              structure[draft.structure],
              industry[draft.industry],
              size[draft.size],
              accounting[draft.accounting],
              migration[draft.migration],
            ].map((pair) => (
              <li key={pair[0]}>{choice(pair)}</li>
            ))}
            <li>
              <bdi>{draft.country}</bdi> · <bdi>{draft.currency}</bdi>
            </li>
          </ul>
          <h5 className="font-medium">{l("Proposed module order", "ترتيب الوحدات المقترح")}</h5>
          <p role="note" className="text-sm text-muted-foreground">
            {l(
              "The central module catalog does not provide complete dependency metadata. This order includes only known dependencies and is not sufficient to approve an implementation plan.",
              "لا يوفّر كتالوج الوحدات المركزي حالياً بيانات التبعيات كاملة. يعرض هذا الترتيب التبعيات المعروفة فقط، ولا يكفي لاعتماد خطة التطبيق.",
            )}
          </p>
          <ol className="list-inside list-decimal break-words">
            {assessment.ordered.map((module) => (
              <li key={module}>{names.get(module)}</li>
            ))}
          </ol>
          <p>
            {
              {
                core: l("Start with a small core rollout.", "ابدأ بتطبيق محدود للوحدات الأساسية."),
                staged: l(
                  "Group the work into a core release and later phases.",
                  "قسّم العمل إلى إصدار أساسي ومراحل لاحقة.",
                ),
                pilot: l(
                  "Validate in a pilot scope before expanding to the group.",
                  "تحقّق في نطاق تجريبي قبل التوسّع للمجموعة.",
                ),
              }[assessment.placement]
            }
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => {
                focusStep.current = true;
                setReview(false);
              }}
            >
              {l("Edit draft", "تعديل المسودة")}
            </Button>
            <a
              className="inline-flex min-h-11 items-center underline"
              href="#implementation-evidence"
            >
              {l("View verified setup evidence", "عرض أدلة الإعداد المتحقّق منها")}
            </a>
          </div>
        </div>
      ) : (
        <form className="grid min-w-0 gap-4" onSubmit={enterReview}>
          <h4 ref={step} tabIndex={-1} className="font-semibold">
            {l("1 of 2 · Setup draft", "١ من ٢ · مسودة الإعداد")}
          </h4>
          <div className="grid gap-3 sm:grid-cols-2">
            {options("profile", l("Setup profile", "مسار الإعداد"), profile)}
            {options("structure", l("Planned hierarchy", "الهيكل المقترح"), structure)}
            {options("industry", l("Industry", "القطاع"), industry)}
            {options("size", l("Business size", "حجم الشركة"), size)}
            <label className="grid min-w-0 gap-1 text-sm">
              {l("Country", "الدولة")}
              <select
                required
                className="min-h-11 w-full rounded-md border bg-background px-2"
                value={draft.country}
                onChange={(event) => {
                  const country = catalog.countries.find(
                    (item) => item.code === event.target.value,
                  );
                  const currency = catalog.currencies.some(
                    (item) => item.code === country?.default_currency,
                  )
                    ? (country?.default_currency ?? "")
                    : "";
                  setDraft((previous) => ({ ...previous, country: country?.code ?? "", currency }));
                }}
              >
                <option value="">{l("Choose a country", "اختَر الدولة")}</option>
                {catalog.countries.map((item) => (
                  <option value={item.code} key={item.code}>
                    {arabic ? (item.name_ar ?? item.name_en) : item.name_en}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-sm">
              {l("Currency", "العملة")}
              <select
                required
                className="min-h-11 w-full rounded-md border bg-background px-2"
                value={draft.currency}
                onChange={(event) => set("currency", event.target.value)}
              >
                <option value="">{l("Choose a currency", "اختَر العملة")}</option>
                {catalog.currencies.map((item) => (
                  <option value={item.code} key={item.code}>
                    {item.code} ·{" "}
                    {(arabic ? (item.name_ar ?? item.name_en) : item.name_en) ?? item.code}
                  </option>
                ))}
              </select>
            </label>
            {options("accounting", l("Accounting plan", "خطة المحاسبة"), accounting)}
            {options("migration", l("Migration plan", "خطة ترحيل البيانات"), migration)}
          </div>
          <fieldset className="grid min-w-0 gap-1">
            <legend className="text-sm font-medium">
              {l("Planned modules", "الوحدات المخططة")}
            </legend>
            <p className="text-sm text-muted-foreground">
              {l(
                "Selections are separate from your subscription and do not grant access.",
                "هذه الاختيارات مستقلة عن الاشتراك ولا تمنح صلاحية الوصول.",
              )}
            </p>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {[...names].map(([code, name]) => (
                <label key={code} className="flex min-h-11 items-center gap-2 break-words text-sm">
                  <input
                    type="checkbox"
                    checked={draft.modules.includes(code)}
                    onChange={(event) =>
                      set(
                        "modules",
                        event.target.checked
                          ? [...draft.modules, code]
                          : draft.modules.filter((value) => value !== code),
                      )
                    }
                  />
                  <span className="min-w-0">{name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {(assessment.missing.length > 0 ||
            assessment.accountingConflict ||
            assessment.migrationConflict ||
            (attempted && !assessment.valid)) && (
            <ul role="status" className="list-inside list-disc text-sm">
              {attempted && !draft.modules.length && (
                <li>{l("Select at least one module.", "اختَر وحدة واحدة على الأقل.")}</li>
              )}
              {assessment.missing.map(({ module, dependency, available }) => (
                <li key={module + dependency}>
                  {names.get(module)}: {l("plan first", "يلزم التخطيط أولًا لـ")}{" "}
                  <bdi>{names.get(dependency) ?? dependency}</bdi>
                  {!available && l(" (not in catalog)", " (غير متاح في الكتالوج)")}
                </li>
              ))}
              {assessment.accountingConflict && (
                <li>
                  {l(
                    "Remove General Ledger or change the accounting plan.",
                    "أزِل دفتر الأستاذ العام أو غيّر خطة المحاسبة.",
                  )}
                </li>
              )}
              {assessment.migrationConflict && (
                <li>
                  {l(
                    "A balance or history migration requires an accounting plan.",
                    "ترحيل الأرصدة أو السجل التاريخي يحتاج خطة محاسبية.",
                  )}
                </li>
              )}
            </ul>
          )}
          <Button type="submit" className="min-h-11 w-full sm:w-fit">
            {l("Review draft", "مراجعة المسودة")}
          </Button>
        </form>
      )}
    </section>
  );
}
