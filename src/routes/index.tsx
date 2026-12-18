import { createFileRoute } from "@tanstack/react-router";
import { ManagedWorkspace, managedWorkspaceEnabled } from "@/components/erp/ManagedWorkspace";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Nexus Cloud ERP by BMK Nexus" },
      {
        name: "description",
        content:
          "Nexus Cloud ERP by BMK Nexus (BMK = Business . Management . Knowledge) — bilingual cloud ERP workspace, in active development. Contact: info@bmknexus.com",
      },
      { property: "og:title", content: "Nexus Cloud ERP by BMK Nexus" },
      {
        property: "og:description",
        content:
          "Nexus Cloud ERP by BMK Nexus (BMK = Business . Management . Knowledge) — bilingual cloud ERP workspace, in active development.",
      },
      { property: "og:url", content: "https://bmknexus.com/" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://bmknexus.com/" }],
  }),
  component: ReleaseWorkspace,
});

function ReleaseWorkspace() {
  if (managedWorkspaceEnabled) return <ManagedWorkspace />;
  return (
    <main className="mx-auto grid min-h-screen max-w-xl content-center gap-3 px-6">
      <h1 className="text-2xl font-bold">Nexus Cloud ERP</h1>
      <p dir="rtl">مساحة العمل غير متاحة حتى يكتمل إعداد الاتصال بقاعدة المشروع.</p>
      <p lang="en">The workspace is unavailable until its database connection is configured.</p>
    </main>
  );
}
