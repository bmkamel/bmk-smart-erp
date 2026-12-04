import { createFileRoute } from "@tanstack/react-router";
import { ErpApp } from "@/components/erp/ErpApp";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BMK Smart ERP — Workspace (Demo preview)" },
      { name: "description", content: "Bilingual Arabic/English ERP workspace with company and branch scope. Demo preview." },
      { property: "og:title", content: "BMK Smart ERP — Workspace" },
      { property: "og:description", content: "Bilingual Arabic/English ERP workspace with company and branch scope." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ErpApp,
});
