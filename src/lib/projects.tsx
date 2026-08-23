import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export interface Project {
  id: string;
  created_by: string;
  title: string;
  notes: string | null;
  due_date: string | null;
  members: string[];
  created_at: string;
  updated_at: string;
}

export type NewProject = {
  title: string;
  notes?: string | null;
  due_date?: string | null;
  members?: string[];
};

interface ProjectsCtx {
  projects: Project[];
  ready: boolean;
  createProject: (p: NewProject) => Promise<Project | null>;
  updateProject: (id: string, patch: Partial<Project>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
}

const Ctx = createContext<ProjectsCtx | null>(null);

export function ProjectsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!user) {
      setProjects([]);
      setReady(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.from("projects").select("*").order("created_at", { ascending: false });
      if (error) {
        const isTableMissing =
          error.code === "PGRST116" ||
          error.code === "PGRST204" ||
          error.code === "PGRST205" ||
          error.code === "42P01" ||
          error.message?.includes("does not exist") ||
          (error as any).status === 404 ||
          (error as any).code === "404";
        if (isTableMissing) {
          console.warn("Supabase 'projects' table unmigrated/not found. Falling back to offline/empty state.");
          if (!cancelled) {
            setProjects([]);
            setReady(true);
          }
        } else {
          console.error("Error fetching projects:", error);
        }
        return;
      }
      if (!cancelled && data) {
        setProjects(data as unknown as Project[]);
        setReady(true);
      }
    })();

    const channel = supabase
      .channel("projects-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "projects" }, (payload) => {
        setProjects((prev) => {
          if (payload.eventType === "DELETE") {
            const old = payload.old as Project;
            return prev.filter((p) => p.id !== old.id);
          }
          const row = payload.new as Project;
          const idx = prev.findIndex((p) => p.id === row.id);
          if (idx === -1) {
            if (payload.eventType === "INSERT" && row.created_by !== user.id) {
              toast(`New group project: ${row.title}`);
            }
            return [row, ...prev];
          }
          const next = prev.slice();
          next[idx] = row;
          return next;
        });
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [user]);

  const createProject: ProjectsCtx["createProject"] = useCallback(async (p) => {
    if (!user) {
      toast.error("Sign in required to create projects");
      return null;
    }
    const payload = {
      created_by: user.id,
      title: p.title,
      notes: p.notes ?? null,
      due_date: p.due_date ?? null,
      members: p.members ?? [],
    };
    const { data, error } = await supabase.from("projects").insert(payload as never).select().single();
    if (error) {
      toast.error(error.message);
      return null;
    }
    return data as unknown as Project;
  }, [user]);

  const updateProject: ProjectsCtx["updateProject"] = useCallback(async (id, patch) => {
    const { error } = await supabase.from("projects").update(patch as never).eq("id", id);
    if (error) toast.error(error.message);
  }, []);

  const deleteProject: ProjectsCtx["deleteProject"] = useCallback(async (id) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
    const { error } = await supabase.from("projects").delete().eq("id", id);
    if (error) toast.error(error.message);
  }, []);

  const value = useMemo<ProjectsCtx>(() => ({
    projects,
    ready,
    createProject,
    updateProject,
    deleteProject,
  }), [projects, ready, createProject, updateProject, deleteProject]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const FALLBACK: ProjectsCtx = {
  projects: [],
  ready: false,
  createProject: async () => null,
  updateProject: async () => { },
  deleteProject: async () => { },
};

export function useProjects() {
  return useContext(Ctx) ?? FALLBACK;
}
