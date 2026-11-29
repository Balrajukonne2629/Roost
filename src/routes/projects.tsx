import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/projects")({
  beforeLoad: ({ search }: { search: Record<string, unknown> }) => {
    throw redirect({
      to: "/work",
      search: { ...search, tab: "projects" },
      replace: true,
    });
  },
  component: () => null,
});
