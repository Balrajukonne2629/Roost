import { createFileRoute } from "@tanstack/react-router";
import { StudyTimer } from "@/components/hive/study-timer";

export const Route = createFileRoute("/timer")({
  head: () => ({ meta: [{ title: "Study timer · Roost" }] }),
  component: StudyTimer,
});
