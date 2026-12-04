import { createFileRoute } from "@tanstack/react-router";
import { ErpApp } from "@/components/erp/ErpApp";
import { ManagedWorkspace, managedWorkspaceEnabled } from "@/components/erp/ManagedWorkspace";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: managedWorkspaceEnabled ? "BMK Smart ERP — Workspace" : "BMK Smart ERP — Demo preview" },
      { name: "description", content: "Bilingual Arabic/English ERP workspace with company and branch scope." },
      { property: "og:title", content: "BMK Smart ERP — Workspace" },
      { property: "og:description", content: "Bilingual Arabic/English ERP workspace with company and branch scope." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: managedWorkspaceEnabled ? ManagedWorkspace : ErpApp,
});
