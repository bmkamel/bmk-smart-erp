import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  accountingFrameworks,
  assessSetup,
  type SetupDraft,
  type SetupEntity,
} from "@/lib/bmk/setupDraft";
import { callRpc } from "@/lib/bmk/rpc";
import {
  listSetupDrafts,
  saveSetupDraft,
  type SavedSetupDraft,
} from "@/lib/bmk/setupDraftPersistence";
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
const framework: Record<(typeof accountingFrameworks)[number], string[]> = {
  ifrs: ["IFRS", "المعايير الدولية للتقارير المالية (IFRS)"],
  us_gaap: ["US GAAP", "المبادئ المحاسبية الأمريكية (US GAAP)"],
  local_gaap: ["Local GAAP", "المعايير المحلية"],
  other: ["Other framework", "إطار محاسبي آخر"],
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
  entities: [
    {
      code: "",
      name: "",
      parentCode: "",
      country: "",
      currency: "",
      accountingFramework: "ifrs",
      frameworkDetails: "",
    },
  ],
  accounting: "existing",
  migration: "none",
  modules: [],
};

type EnterpriseSetupAssistantProps = {
  token: string;
  arabic: boolean;
  tenantId: string;
};

export function EnterpriseSetupAssistant(props: EnterpriseSetupAssistantProps) {
  return (
    <ScopedEnterpriseSetupAssistant
      key={JSON.stringify([props.tenantId, props.token])}
      {...props}
    />
  );
}

function ScopedEnterpriseSetupAssistant({
  token,
  arabic,
  tenantId,
}: EnterpriseSetupAssistantProps) {
  const [catalog, setCatalog] = useState<TrialSignupReferenceLists | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState<SetupDraft>(initial);
  const [review, setReview] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [savedDrafts, setSavedDrafts] = useState<SavedSetupDraft[]>([]);
  const [draftListState, setDraftListState] = useState<
    "idle" | "loading" | "ready" | "unavailable"
  >("idle");
  const [activeDraft, setActiveDraft] = useState<SavedSetupDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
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
  const moduleDependencies = catalog?.modules.every((module) => module.dependencies !== undefined)
    ? new Map(catalog.modules.map((module) => [module.code, module.dependencies!]))
    : undefined;
  const assessment = assessSetup(draft, {
    countries: new Set(catalog?.countries.map((country) => country.code)),
    currencies: new Set(catalog?.currencies.map((currency) => currency.code)),
    modules: new Set(names.keys()),
    ...(moduleDependencies ? { moduleDependencies } : {}),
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
        onChange={(event) => {
          const value = event.target.value as SetupDraft[K];
          if (key === "structure" && value !== "group") {
            setDraft((previous) => ({
              ...previous,
              structure: value as SetupDraft["structure"],
              entities: previous.entities.map((entity) => ({
                ...entity,
                parentCode: value === "group" ? entity.parentCode : "",
              })),
            }));
          } else {
            set(key, value);
          }
        }}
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
  async function loadSavedDrafts() {
    if (!tenantId) {
      setDraftListState("unavailable");
      return;
    }
    setDraftListState("loading");
    setSavedDrafts([]);
    try {
      const records = await listSetupDrafts(tenantId, token);
      setSavedDrafts(records);
      setDraftListState("ready");
    } catch {
      setDraftListState("unavailable");
    }
  }

  async function persistDraft() {
    if (!tenantId || !assessment.valid || saving) return;
    setSaving(true);
    setSaveMessage("");
    try {
      const saved = await saveSetupDraft(tenantId, token, activeDraft, draft);
      setActiveDraft(saved);
      setSavedDrafts((current) =>
        [saved, ...current.filter((item) => item.id !== saved.id)].slice(0, 10),
      );
      setDraftListState("ready");
      setSaveMessage(
        l(
          "Draft saved. It remains a proposal and was not applied.",
          "حُفظت المسودة كمقترح ولم تُطبّق.",
        ),
      );
    } catch {
      setSaveMessage(
        l(
          "The draft could not be saved. Reload saved proposals in case another editor changed it. This plan remains unapplied.",
          "تعذّر حفظ المسودة. أعد تحميل المقترحات فقد يكون مستخدم آخر قد عدّلها. تظل هذه الخطة غير مطبّقة.",
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  function resumeSavedDraft(saved: SavedSetupDraft) {
    setDraft(saved.payload);
    setActiveDraft(saved);
    setAttempted(false);
    setReview(false);
    setSaveMessage(
      l(
        "Saved proposal resumed. Review it before saving changes.",
        "استُؤنف المقترح المحفوظ. راجعه قبل حفظ التعديلات.",
      ),
    );
    focusStep.current = true;
  }

  function updateEntity(index: number, update: Partial<SetupEntity>) {
    setDraft((previous) => ({
      ...previous,
      entities: previous.entities.map((entity, position) => {
        if (position === index) return { ...entity, ...update };
        const oldCode = previous.entities[index]?.code;
        if (update.code !== undefined && entity.parentCode === oldCode) {
          return { ...entity, parentCode: update.code };
        }
        return entity;
      }),
    }));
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
            tenantId
              ? "Unsaved edits clear when this assistant closes or its tenant scope changes. You can save a proposal and resume it later; saving never approves or applies it."
              : "This proposal is not saved because a tenant scope is unavailable; nothing will be saved locally.",
            tenantId
              ? "تُحذف التعديلات غير المحفوظة عند إغلاق المساعد أو تغيير نطاق المستأجر. يمكنك حفظ المقترح واستئنافه لاحقاً؛ الحفظ لا يعتمد الخطة ولا يطبّقها."
              : "لن يُحفظ هذا المقترح لعدم توفر نطاق مستأجر، ولن يُحفظ محلياً.",
          )}
        </p>
      </div>
      {catalog && tenantId && (
        <div className="grid gap-2 rounded-md border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-medium">
              {l("Saved setup proposals", "مقترحات الإعداد المحفوظة")}
            </h4>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={draftListState === "loading"}
              onClick={() => void loadSavedDrafts()}
            >
              {draftListState === "loading"
                ? l("Loading saved drafts…", "جارٍ تحميل المسودات المحفوظة…")
                : l("Load saved drafts", "تحميل المسودات المحفوظة")}
            </Button>
          </div>
          {draftListState === "unavailable" && (
            <p role="status" className="text-sm text-muted-foreground">
              {l(
                "Saved drafts are unavailable for this account or server version. Nothing was saved locally.",
                "المسودات المحفوظة غير متاحة لهذا الحساب أو إصدار الخادم. لم يُحفظ شيء محلياً.",
              )}
            </p>
          )}
          {draftListState === "ready" && savedDrafts.length === 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              {l("No resumable drafts were found.", "لم يتم العثور على مسودات قابلة للاستئناف.")}
            </p>
          )}
          {savedDrafts.map((saved) => (
            <div key={saved.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm">
                {l("Updated", "آخر تحديث")} <bdi>{new Date(saved.updated_at).toLocaleString()}</bdi>
              </span>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => resumeSavedDraft(saved)}
              >
                {l("Resume saved proposal", "استئناف المقترح المحفوظ")}
              </Button>
            </div>
          ))}
        </div>
      )}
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
          </ul>
          <h5 className="font-medium">
            {l("Planned legal entities", "الكيانات القانونية المخططة")}
          </h5>
          <ul className="grid gap-2">
            {assessment.orderedEntities.map(({ entity, depth }) => (
              <li
                key={entity.code}
                className="rounded-md border p-3"
                style={{ marginInlineStart: `${depth * 1.25}rem` }}
              >
                {depth > 0 && <span aria-hidden="true">↳ </span>}
                <bdi>{entity.code}</bdi> · {entity.name} · <bdi>{entity.country}</bdi> ·{" "}
                <bdi>{entity.currency}</bdi> · {choice(framework[entity.accountingFramework])}
                {entity.accountingFramework === "other" && ` · ${entity.frameworkDetails}`}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            {l(
              "Accounting frameworks are proposed per entity and require confirmation against local requirements before implementation.",
              "الأطر المحاسبية مقترحة لكل كيان، ويلزم التحقق من ملاءمتها للمتطلبات المحلية قبل التنفيذ.",
            )}
          </p>
          <h5 className="font-medium">{l("Proposed module order", "ترتيب الوحدات المقترح")}</h5>
          <p role="note" className="text-sm text-muted-foreground">
            {assessment.dependencyMetadataComplete
              ? l(
                  "Dependencies were ordered from the complete active module catalog. Review the proposed prerequisites before implementation approval.",
                  "رُتّبت التبعيات استناداً إلى بيانات كتالوج الوحدات النشطة كاملةً. راجع المتطلبات المقترحة قبل اعتماد التنفيذ.",
                )
              : l(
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
          {saveMessage && (
            <p role="status" className="text-sm">
              {saveMessage}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={!tenantId || !assessment.valid || saving}
              onClick={() => void persistDraft()}
            >
              {saving ? l("Saving…", "جارٍ الحفظ…") : l("Save proposal", "حفظ المقترح")}
            </Button>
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
            {options("accounting", l("Accounting plan", "خطة المحاسبة"), accounting)}
            {options("migration", l("Migration plan", "خطة ترحيل البيانات"), migration)}
          </div>
          <fieldset className="grid min-w-0 gap-3 rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">
              {l("Legal entities", "الكيانات القانونية")}
            </legend>
            <p className="text-sm text-muted-foreground">
              {l(
                "Plan country, operating currency and accounting framework separately for each legal entity. Values come from the verified reference catalog where available.",
                "خطّط الدولة وعملة التشغيل والإطار المحاسبي لكل كيان قانوني على حدة. تُختار الدولة والعملة من الكتالوج المرجعي المتحقق منه.",
              )}
            </p>
            {draft.entities.map((entity, index) => (
              <div
                key={index}
                className="grid min-w-0 gap-3 rounded-md bg-muted/30 p-3 sm:grid-cols-2"
              >
                <label className="grid min-w-0 gap-1 text-sm">
                  {l("Entity code", "رمز الكيان")}
                  <input
                    required
                    maxLength={24}
                    className="min-h-11 rounded-md border bg-background px-2"
                    value={entity.code}
                    onChange={(event) => updateEntity(index, { code: event.target.value })}
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-sm">
                  {l("Legal entity name", "اسم الكيان القانوني")}
                  <input
                    required
                    maxLength={120}
                    className="min-h-11 rounded-md border bg-background px-2"
                    value={entity.name}
                    onChange={(event) => updateEntity(index, { name: event.target.value })}
                  />
                </label>
                {draft.structure === "group" && (
                  <label className="grid min-w-0 gap-1 text-sm sm:col-span-2">
                    {l("Parent legal entity", "الكيان القانوني الأم")}
                    <select
                      className="min-h-11 rounded-md border bg-background px-2"
                      value={entity.parentCode}
                      onChange={(event) => updateEntity(index, { parentCode: event.target.value })}
                    >
                      <option value="">{l("Top-level entity", "كيان رئيسي")}</option>
                      {draft.entities.map(
                        (candidate, parentIndex) =>
                          parentIndex !== index && (
                            <option
                              key={parentIndex}
                              value={candidate.code}
                              disabled={!candidate.code.trim()}
                            >
                              {l("Entity", "الكيان")} {parentIndex + 1} · {candidate.code} ·{" "}
                              {candidate.name}
                            </option>
                          ),
                      )}
                    </select>
                  </label>
                )}
                <label className="grid min-w-0 gap-1 text-sm">
                  {l("Country", "الدولة")}
                  <select
                    required
                    className="min-h-11 rounded-md border bg-background px-2"
                    value={entity.country}
                    onChange={(event) => {
                      const country = catalog.countries.find(
                        (item) => item.code === event.target.value,
                      );
                      const currency = catalog.currencies.some(
                        (item) => item.code === country?.default_currency,
                      )
                        ? (country?.default_currency ?? "")
                        : "";
                      updateEntity(index, { country: country?.code ?? "", currency });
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
                  {l("Operating currency", "عملة التشغيل")}
                  <select
                    required
                    className="min-h-11 rounded-md border bg-background px-2"
                    value={entity.currency}
                    onChange={(event) => updateEntity(index, { currency: event.target.value })}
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
                <label className="grid min-w-0 gap-1 text-sm sm:col-span-2">
                  {l("Accounting framework for this entity", "الإطار المحاسبي لهذا الكيان")}
                  <select
                    required
                    className="min-h-11 rounded-md border bg-background px-2"
                    value={entity.accountingFramework}
                    onChange={(event) =>
                      updateEntity(index, {
                        accountingFramework: event.target
                          .value as SetupEntity["accountingFramework"],
                      })
                    }
                  >
                    {accountingFrameworks.map((item) => (
                      <option key={item} value={item}>
                        {choice(framework[item])}
                      </option>
                    ))}
                  </select>
                </label>
                {entity.accountingFramework === "other" && (
                  <label className="grid min-w-0 gap-1 text-sm sm:col-span-2">
                    {l("Framework name", "اسم الإطار المحاسبي")}
                    <input
                      required
                      maxLength={120}
                      className="min-h-11 rounded-md border bg-background px-2"
                      value={entity.frameworkDetails}
                      onChange={(event) =>
                        updateEntity(index, { frameworkDetails: event.target.value })
                      }
                    />
                  </label>
                )}
                {draft.entities.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 sm:col-span-2"
                    onClick={() =>
                      setDraft((previous) => ({
                        ...previous,
                        entities: previous.entities
                          .filter((_, position) => position !== index)
                          .map((entity) =>
                            entity.parentCode === previous.entities[index]?.code
                              ? {
                                  ...entity,
                                  parentCode: previous.entities[index]?.parentCode ?? "",
                                }
                              : entity,
                          ),
                      }))
                    }
                  >
                    {l("Remove entity", "حذف الكيان")}
                  </Button>
                )}
              </div>
            ))}
            {draft.structure === "group" && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full sm:w-fit"
                onClick={() =>
                  setDraft((previous) => ({
                    ...previous,
                    entities: [
                      ...previous.entities,
                      {
                        code: "",
                        name: "",
                        parentCode: previous.entities[0]?.code ?? "",
                        country: "",
                        currency: "",
                        accountingFramework: "ifrs",
                        frameworkDetails: "",
                      },
                    ],
                  }))
                }
              >
                {l("Add legal entity", "إضافة كيان قانوني")}
              </Button>
            )}
            {attempted && assessment.duplicateEntities && (
              <p role="alert" className="text-sm text-destructive">
                {l(
                  "Entity codes and names must be unique.",
                  "يجب أن تكون رموز الكيانات وأسماؤها فريدة.",
                )}
              </p>
            )}
            {attempted && !assessment.validEntityFields && !assessment.duplicateEntities && (
              <p role="alert" className="text-sm text-destructive">
                {l(
                  "Complete each entity with a unique code, name, catalog country and currency. A non-group plan supports one legal entity.",
                  "أكمل لكل كيان رمزاً واسماً فريداً ودولة وعملة من الكتالوج. الخطة خارج هيكل المجموعة تدعم كياناً قانونياً واحداً.",
                )}
              </p>
            )}
            {attempted && !assessment.validHierarchy && (
              <p role="alert" className="text-sm text-destructive">
                {l(
                  "A group must have one top-level entity, valid parent links and no hierarchy cycles.",
                  "يجب أن تحتوي المجموعة على كيان رئيسي واحد وروابط أم صحيحة دون دورات في الهيكل.",
                )}
              </p>
            )}
          </fieldset>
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
            assessment.dependencyCycle ||
            assessment.duplicateModules ||
            assessment.profileConflict ||
            (attempted && !assessment.valid)) && (
            <ul role="status" className="list-inside list-disc text-sm">
              {assessment.profileConflict && (
                <li>
                  {l(
                    "Express requires one company; Professional supports one company or branches, not a group; Enterprise requires a group with at least two legal entities.",
                    "يتطلب المسار السريع شركة واحدة؛ ويدعم المسار الاحترافي شركة واحدة أو فروعاً لا مجموعة؛ ويتطلب المسار المؤسسي مجموعة تضم كيانين قانونيين على الأقل.",
                  )}
                </li>
              )}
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
              {assessment.dependencyCycle && (
                <li>
                  {l(
                    "The active module catalog contains a dependency cycle. Ask the catalog owner to correct it.",
                    "يحتوي كتالوج الوحدات النشطة على دورة في التبعيات. اطلب من مسؤول الكتالوج تصحيحها.",
                  )}
                </li>
              )}
              {assessment.duplicateModules && (
                <li>
                  {l(
                    "The module selection contains duplicates.",
                    "يتضمن اختيار الوحدات عناصر مكررة.",
                  )}
                </li>
              )}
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
          {saveMessage && (
            <p role="status" className="text-sm">
              {saveMessage}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-fit"
            disabled={!assessment.valid || saving}
            onClick={() => void persistDraft()}
          >
            {saving ? l("Saving…", "جارٍ الحفظ…") : l("Save proposal", "حفظ المقترح")}
          </Button>
          <Button type="submit" className="min-h-11 w-full sm:w-fit">
            {l("Review draft", "مراجعة المسودة")}
          </Button>
        </form>
      )}
    </section>
  );
}
