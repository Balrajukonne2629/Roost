import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/tasks")({
  beforeLoad: ({ search }: { search: Record<string, unknown> }) => {
    throw redirect({
      to: "/work",
      search: { ...search, tab: "tasks" },
      replace: true,
    });
  },
  component: () => null,
});
