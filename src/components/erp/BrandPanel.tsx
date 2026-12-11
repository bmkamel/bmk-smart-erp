import { BarChart3, Boxes, Globe2, GraduationCap, Handshake, Settings2, Users } from "lucide-react";
import globe from "@/assets/bmk-brand-globe.png.asset.json";
import { t } from "@/lib/i18n";

export function BrandPanel({ arabic }: { arabic: boolean }) {
  const lang = arabic ? "ar" : "en";
  const modules = [
    { icon: BarChart3, key: "brandFinance" },
    { icon: Users, key: "brandPeople" },
    { icon: Boxes, key: "brandSupply" },
    { icon: Handshake, key: "brandCrm" },
    { icon: Settings2, key: "brandOperations" },
    { icon: GraduationCap, key: "brandEducation" },
  ] as const;
  return (
    <section className="bmk-brand nexus-brand" aria-label="BMK Nexus Cloud ERP">
      <div className="nexus-globe-stage">
        <img src={globe.url} alt="" className="auth-globe nexus-globe" fetchPriority="high" />
      </div>
      <div className="nexus-logo" dir="ltr">
        <Globe2 aria-hidden="true" className="nexus-logo-icon" strokeWidth={1} />
        <div>
          <p className="bmk-wordmark">BMK</p>
          <p className="nexus-product-name"><span>NEXUS</span> CLOUD ERP</p>
        </div>
      </div>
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
