import { BarChart3, Boxes, Handshake, Settings2, Users } from "lucide-react";
import { NEXUS_CLOUD_ERP_LOGO } from "@/assets/nexus-cloud-erp-logo";
import { t } from "@/lib/i18n";

export function BrandPanel({ arabic }: { arabic: boolean }) {
  const lang = arabic ? "ar" : "en";
  const modules = [
    { icon: BarChart3, key: "brandFinance" },
    { icon: Users, key: "brandPeople" },
    { icon: Boxes, key: "brandSupply" },
    { icon: Handshake, key: "brandCrm" },
    { icon: Settings2, key: "brandOperations" },
  ] as const;
  return (
    <section className="bmk-brand nexus-brand" aria-label="BMK Nexus Cloud ERP">
      <h1 className="sr-only">BMK Nexus Cloud ERP</h1>
      <p className="sr-only">Business . Management . Knowledge</p>
      <img
        src={NEXUS_CLOUD_ERP_LOGO}
        alt="BMK — Business . Management . Knowledge — Nexus Cloud ERP"
        className="nexus-approved-logo"
        fetchPriority="high"
      />
      <p className="nexus-brand-values" dir={arabic ? "rtl" : "ltr"}>
        {t("brandValues", lang)}
      </p>
      <div className="nexus-brand-modules" dir={arabic ? "rtl" : "ltr"}>
        {modules.map(({ icon: Icon, key }) => (
          <div key={key}>
            <Icon aria-hidden="true" strokeWidth={1.5} />
            <span>{t(key, lang)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
