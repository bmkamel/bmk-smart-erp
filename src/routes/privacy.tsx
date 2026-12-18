import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/erp/LegalPage";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Nexus Cloud ERP by BMK Nexus" },
      {
        name: "description",
        content:
          "Privacy Policy for Nexus Cloud ERP by BMK Nexus (BMK = Business . Management . Knowledge), a bilingual cloud ERP in active development. سياسة خصوصية برنامج Nexus Cloud ERP.",
      },
      { property: "og:title", content: "Privacy Policy — Nexus Cloud ERP by BMK Nexus" },
      {
        property: "og:description",
        content: "Privacy Policy for Nexus Cloud ERP by BMK Nexus, in active development.",
      },
      { property: "og:url", content: "https://bmknexus.com/privacy" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Nexus Cloud ERP" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://bmknexus.com/privacy" }],
  }),
  component: PrivacyRoute,
});

function PrivacyRoute() {
  return <LegalPage kind="privacy" />;
}
