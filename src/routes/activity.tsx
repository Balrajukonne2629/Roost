import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/activity")({
  beforeLoad: ({ search }: { search: Record<string, unknown> }) => {
    throw redirect({
      to: "/team",
      search: { ...search, tab: "activity" },
      replace: true,
    });
  },
  component: () => null,
});
