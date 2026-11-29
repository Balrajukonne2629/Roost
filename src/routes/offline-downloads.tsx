import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/offline-downloads")({
  beforeLoad: ({ search }: { search: Record<string, unknown> }) => {
    throw redirect({
      to: "/vault",
      search: { ...search, tab: "downloads" },
      replace: true,
    });
  },
  component: () => null,
});
