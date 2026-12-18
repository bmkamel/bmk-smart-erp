import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/erp/LegalPage";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Use — Nexus Cloud ERP by BMK Nexus" },
      {
        name: "description",
        content:
          "Terms of Use for Nexus Cloud ERP by BMK Nexus (BMK = Business . Management . Knowledge), a bilingual cloud ERP in active development. شروط استخدام برنامج Nexus Cloud ERP.",
      },
      { property: "og:title", content: "Terms of Use — Nexus Cloud ERP by BMK Nexus" },
      {
        property: "og:description",
        content: "Terms of Use for Nexus Cloud ERP by BMK Nexus, in active development.",
      },
      { property: "og:url", content: "https://bmknexus.com/terms" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Nexus Cloud ERP" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://bmknexus.com/terms" }],
  }),
  component: TermsRoute,
});

function TermsRoute() {
  return <LegalPage kind="terms" />;
}
