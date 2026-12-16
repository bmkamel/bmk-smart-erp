import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrganizationAdministrationWorkspace } from "@/components/erp/OrganizationAdministrationWorkspace";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const tenantId = "11111111-aaaa-4111-8111-111111111111";
const groupId = "22222222-aaaa-4222-8222-222222222222";
const uaeCompanyId = "33333333-aaaa-4333-8333-333333333333";
const usCompanyId = "44444444-aaaa-4444-8444-444444444444";

const companies = [
  {
    id: uaeCompanyId,
    code: "GULF",
    name: "Gulf Trading",
    base_currency: "AED",
    country_code: "AE",
    tax_regime: "UAE-VAT",
    disabled_modules: [],
  },
  {
    id: usCompanyId,
    code: "NORTH",
    name: "North Trading",
    base_currency: "USD",
    country_code: "US",
    tax_regime: "US-SALES-TAX",
    disabled_modules: [],
  },
];

const overview = {
  subscription_active: true,
  group_default_country: "AE",
  presentation_currency: "AED",
  groups: [{ id: groupId, code: "GRP", name: "Holding" }],
  modules: [{ code: "gl", name: "General ledger", category: "Finance" }],
  companies,
};

const settingsByCompany = {
  [uaeCompanyId]: {
    company_id: uaeCompanyId,
    country_code: "AE",
    tax_regime: "UAE-VAT",
    fiscal_calendar: "JAN-DEC",
  },
  [usCompanyId]: {
    company_id: usCompanyId,
    country_code: "US",
    tax_regime: "US-SALES-TAX",
    fiscal_calendar: "OCT-SEP",
  },
};

function companyCard(name: string) {
  const heading = screen.getByRole("heading", { name });
  const article = heading.closest("article");
  if (!article) throw new Error(`Missing company card for ${name}`);
  return within(article);
}

describe("multi-company jurisdiction onboarding", () => {
  beforeEach(() => {
    callRpcMock.mockReset();
    callRpcMock.mockImplementation((name: string, args?: { c?: string }) => {
      if (name === "bmk_group_overview") return Promise.resolve(overview);
      if (name === "bmk_reference_lists")
        return Promise.resolve({
          countries: [
            {
              code: "AE",
              name_en: "United Arab Emirates",
              name_ar: "الإمارات",
              default_currency: "AED",
            },
            {
              code: "US",
              name_en: "United States",
              name_ar: "الولايات المتحدة",
              default_currency: "USD",
            },
          ],
          currencies: [
            { code: "AED", name_en: "UAE dirham", name_ar: "درهم إماراتي" },
            { code: "USD", name_en: "US dollar", name_ar: "دولار أمريكي" },
          ],
          modules: [],
        });
      if (name === "bmk_company_settings_get")
        return Promise.resolve(
          args?.c ? settingsByCompany[args.c as keyof typeof settingsByCompany] : null,
        );
      return Promise.resolve(undefined);
    });
  });

  it.each([
    {
      arabic: false,
      groupCurrencyLabel: "Group presentation currency",
      saveGroupLabel: "Save group setting",
      groupSavedMessage: "Group presentation currency saved.",
      companySettingsLabel: "Company settings and access",
      closeSettingsLabel: "Close settings",
      countryLabel: "Country",
      taxLabel: "Tax regime",
      calendarLabel: "Fiscal calendar",
      saveCompanyLabel: "Save settings",
      companySavedMessage: "Company legal and calendar settings saved.",
    },
    {
      arabic: true,
      groupCurrencyLabel: "عملة العرض للمجموعة",
      saveGroupLabel: "حفظ إعداد المجموعة",
      groupSavedMessage: "حُفظت عملة عرض المجموعة.",
      companySettingsLabel: "إعدادات الشركة وصلاحياتها",
      closeSettingsLabel: "إغلاق الإعدادات",
      countryLabel: "الدولة",
      taxLabel: "النظام الضريبي",
      calendarLabel: "التقويم المالي",
      saveCompanyLabel: "حفظ الإعدادات",
      companySavedMessage: "حُفظت البيانات القانونية وإعدادات التقويم للشركة.",
    },
  ])(
    "keeps legal settings and currencies scoped per company (Arabic: $arabic)",
    async ({
      arabic,
      groupCurrencyLabel,
      saveGroupLabel,
      groupSavedMessage,
      companySettingsLabel,
      closeSettingsLabel,
      countryLabel,
      taxLabel,
      calendarLabel,
      saveCompanyLabel,
      companySavedMessage,
    }) => {
      render(
        <OrganizationAdministrationWorkspace tenantId={tenantId} token="token" arabic={arabic} />,
      );

      await screen.findByRole("heading", {
        name: arabic ? "إدارة المجموعة" : "Group administration",
      });

      fireEvent.change(screen.getByLabelText(groupCurrencyLabel), {
        target: { value: "GBP" },
      });
      fireEvent.click(screen.getByRole("button", { name: saveGroupLabel }));
      await screen.findByText(groupSavedMessage);

      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_set_group_presentation_currency",
        { p_tenant_id: tenantId, p_currency: "GBP" },
        "token",
      );
      expect(callRpcMock).not.toHaveBeenCalledWith(
        "bmk_set_group_presentation_currency",
        expect.objectContaining({ c: uaeCompanyId }),
        "token",
      );
      expect(callRpcMock).not.toHaveBeenCalledWith(
        "bmk_set_group_presentation_currency",
        expect.objectContaining({ c: usCompanyId }),
        "token",
      );

      expect(screen.getByText("GULF · AED")).toBeInTheDocument();
      expect(screen.getByText("NORTH · USD")).toBeInTheDocument();
      expect(screen.getByLabelText(groupCurrencyLabel)).toHaveValue("GBP");

      const companiesToCheck = [
        {
          name: "Gulf Trading",
          id: uaeCompanyId,
          country: "AE",
          tax: "UAE-VAT",
          calendar: "JAN-DEC",
          savedCalendar: "APR-MAR",
        },
        {
          name: "North Trading",
          id: usCompanyId,
          country: "US",
          tax: "US-SALES-TAX",
          calendar: "OCT-SEP",
          savedCalendar: "JUL-JUN",
        },
      ];

      for (const company of companiesToCheck) {
        const card = companyCard(company.name);
        fireEvent.click(card.getByRole("button", { name: companySettingsLabel }));

        await waitFor(() =>
          expect(callRpcMock).toHaveBeenCalledWith(
            "bmk_company_settings_get",
            { t: tenantId, c: company.id },
            "token",
          ),
        );

        await waitFor(() =>
          expect(card.getByLabelText(countryLabel)).toHaveValue(company.country),
        );
        expect(card.getByLabelText(taxLabel)).toHaveValue(company.tax);
        const calendar = card.getByLabelText(calendarLabel);
        expect(calendar).toHaveValue(company.calendar);

        fireEvent.change(calendar, { target: { value: company.savedCalendar } });
        const priorSaveCount = callRpcMock.mock.calls.filter(
          (call) => call[0] === "bmk_set_company_settings",
        ).length;
        fireEvent.click(card.getByRole("button", { name: saveCompanyLabel }));
        await screen.findByText(companySavedMessage);

        const saves = callRpcMock.mock.calls.filter(
          (call) => call[0] === "bmk_set_company_settings",
        );
        expect(saves).toHaveLength(priorSaveCount + 1);
        expect(saves[priorSaveCount]).toEqual([
          "bmk_set_company_settings",
          {
            t: tenantId,
            c: company.id,
            p_country: company.country,
            p_tax_regime: company.tax,
            p_fiscal_calendar: company.savedCalendar,
          },
          "token",
        ]);

        fireEvent.click(card.getByRole("button", { name: closeSettingsLabel }));
      }

      expect(screen.getByText("GULF · AED")).toBeInTheDocument();
      expect(screen.getByText("NORTH · USD")).toBeInTheDocument();

      const companySaves = callRpcMock.mock.calls.filter(
        (call) => call[0] === "bmk_set_company_settings",
      );
      expect(companySaves).toHaveLength(2);
      expect(companySaves.map((call) => call[1].c)).toEqual([uaeCompanyId, usCompanyId]);
    },
  );
});
