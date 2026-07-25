import { createFileRoute } from "@tanstack/react-router";
import { openQuickAdd } from "@/lib/hive-store";
import { useProjects } from "@/lib/projects";
import { Button } from "@/components/ui/button";
import { FolderKanban, Plus, CalendarDays } from "lucide-react";

export const Route = createFileRoute("/projects")({
  head: () => ({ meta: [{ title: "Projects · Roost" }] }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const { projects } = useProjects();
  return (
    <div className="p-4 lg:p-6 max-w-[1400px] space-y-5">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Team</div>
          <h1 className="text-lg font-semibold tracking-tight mt-0.5 truncate">Projects</h1>
        </div>
        <Button size="sm" onClick={() => openQuickAdd("project")} className="h-8 gap-1.5 text-[12.5px] shrink-0">
          <Plus className="w-3.5 h-3.5" /> <span className="hidden sm:inline">New project</span>
        </Button>
      </header>

      {projects.length === 0 ? (
        <div className="hive-card p-10 text-center text-[13px] text-muted-foreground">
          <FolderKanban className="w-5 h-5 mx-auto mb-2 opacity-40" />
          No projects yet. Create one to start collaborating.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {projects.map(p => {
            const dueDate = p.due_date;
            const createdAt = p.created_at;
            return (
              <div key={p.id} className="hive-card p-3.5">
                <div className="text-[13px] font-medium">{p.title}</div>
                {p.notes && <div className="text-[12px] text-muted-foreground mt-1 line-clamp-2">{p.notes}</div>}
                <div className="flex items-center gap-3 mt-3 text-[11px] text-muted-foreground">
                  {dueDate && <span className="flex items-center gap-1"><CalendarDays className="w-3 h-3" />{new Date(dueDate).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>}
                  <span className="ml-auto">{new Date(createdAt).toLocaleDateString()}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
