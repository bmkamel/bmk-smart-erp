import { createFileRoute } from "@tanstack/react-router";
import { ManagedWorkspace, managedWorkspaceEnabled } from "@/components/erp/ManagedWorkspace";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BMK Nexus — Cloud ERP" },
      {
        name: "description",
        content: "BMK Nexus Cloud ERP — Contact: info@bmknexus.com · +971559276944",
      },
      { property: "og:title", content: "BMK Nexus — Cloud ERP" },
      { property: "og:description", content: "Cloud ERP" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReleaseWorkspace,
});

function ReleaseWorkspace() {
  if (managedWorkspaceEnabled) return <ManagedWorkspace />;
  return (
    <main className="mx-auto grid min-h-screen max-w-xl content-center gap-3 px-6">
      <h1 className="text-2xl font-bold">BMK Nexus</h1>
      <p dir="rtl">مساحة العمل غير متاحة حتى يكتمل إعداد الاتصال بقاعدة المشروع.</p>
      <p lang="en">The workspace is unavailable until its database connection is configured.</p>
    </main>
  );
}
