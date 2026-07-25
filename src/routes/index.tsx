import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "@/components/hive/dashboard";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard · Roost" },
      { name: "description", content: "Live team overview, study sessions, and quick actions." },
    ],
  }),
  component: Dashboard,
});
