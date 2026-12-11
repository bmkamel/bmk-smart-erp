import { BarChart3, Boxes, GraduationCap, Settings2, Users } from "lucide-react";
import globe from "@/assets/bmk-brand-globe.png.asset.json";
import { t } from "@/lib/i18n";

export function BrandPanel({ arabic }: { arabic: boolean }) {
  const lang = arabic ? "ar" : "en";
  const modules = [
    { icon: BarChart3, key: "brandFinance" },
    { icon: Users, key: "brandPeople" },
    { icon: Boxes, key: "brandSupply" },
    { icon: GraduationCap, key: "brandEducation" },
    { icon: Settings2, key: "brandOperations" },
  ] as const;
  return (
    <section className="bmk-brand" aria-label="BMK SMART ERP">
      <img src={globe.url} alt="" className="auth-globe mx-auto aspect-[479/326] w-full max-w-[490px] object-contain" fetchPriority="high" />
      <div className="text-center" dir="ltr">
        <p className="bmk-wordmark">BMK</p>
        <p className="mt-1 text-2xl font-medium">SMART ERP</p>
      </div>
      <p className="mt-5 text-center text-sm text-muted-foreground">{t("brandTagline", lang)}</p>
      <div className="mt-8 grid grid-cols-5 gap-2 border-t border-border pt-5">
        {modules.map(({ icon: Icon, key }) => (
          <div key={key} className="flex min-w-0 flex-col items-center gap-2 text-center">
            <Icon className="size-6 text-primary" strokeWidth={1.4} />
            <span className="text-xs text-muted-foreground">{t(key, lang)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}