import { createFileRoute } from "@tanstack/react-router";
import { CommandCenter } from "@/components/erp/command-center/CommandCenter";

export const Route = createFileRoute("/command-center")({
  head: () => ({
    meta: [
      { title: "Command Center — BMK Nexus ERP" },
      {
        name: "description",
        content: "Global operations and financial command center for BMK Nexus Cloud ERP.",
      },
      { property: "og:title", content: "Command Center — BMK Nexus ERP" },
      {
        property: "og:description",
        content: "Global operations and financial command center for BMK Nexus Cloud ERP.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CommandCenter,
});
