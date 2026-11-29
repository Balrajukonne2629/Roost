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

const CACHE_KEY = "roost_cached_projects";

function getCachedProjects(): Project[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCachedProjects(items: Project[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(items));
  } catch {}
}

export function ProjectsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[]>(() => getCachedProjects());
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
            // Preserve locally created projects instead of blanking out
            const cached = getCachedProjects();
            setProjects(cached);
            setReady(true);
          }
        } else {
          console.error("Error fetching projects:", error);
        }
        return;
      }
      if (!cancelled && data) {
        const remote = data as unknown as Project[];
        setProjects(remote);
        saveCachedProjects(remote);
        setReady(true);
      }
    })();

    const channel = supabase
      .channel("projects-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "projects" }, (payload) => {
        setProjects((prev) => {
          if (payload.eventType === "DELETE") {
            const old = payload.old as Project;
            const next = prev.filter((p) => p.id !== old.id);
            saveCachedProjects(next);
            return next;
          }
          const row = payload.new as Project;
          const idx = prev.findIndex((p) => p.id === row.id);
          let next: Project[];
          if (idx === -1) {
            if (payload.eventType === "INSERT" && row.created_by !== user.id) {
              toast(`New group project: ${row.title}`);
            }
            next = [row, ...prev];
          } else {
            next = prev.slice();
            next[idx] = row;
          }
          saveCachedProjects(next);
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
    try {
      const { data, error } = await supabase.from("projects").insert(payload as never).select().single();
      if (error) {
        // Table unmigrated or network down -> fallback to local creation
        const localProject: Project = {
          id: `local-project-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
          ...payload,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        setProjects((prev) => {
          const next = [localProject, ...prev];
          saveCachedProjects(next);
          return next;
        });
        toast.info("Project saved locally (unmigrated table)");
        return localProject;
      }
      const remote = data as unknown as Project;
      setProjects((prev) => {
        const next = [remote, ...prev.filter((x) => x.id !== remote.id)];
        saveCachedProjects(next);
        return next;
      });
      return remote;
    } catch {
      const localProject: Project = {
        id: `local-project-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        ...payload,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      setProjects((prev) => {
        const next = [localProject, ...prev];
        saveCachedProjects(next);
        return next;
      });
      return localProject;
    }
  }, [user]);

  const updateProject: ProjectsCtx["updateProject"] = useCallback(async (id, patch) => {
    setProjects((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx === -1) return prev;
      const next = prev.slice();
      next[idx] = { ...next[idx], ...patch, updated_at: new Date().toISOString() };
      saveCachedProjects(next);
      return next;
    });
    try {
      const { error } = await supabase.from("projects").update(patch as never).eq("id", id);
      if (error && !error.message?.includes("does not exist")) toast.error(error.message);
    } catch {}
  }, []);

  const deleteProject: ProjectsCtx["deleteProject"] = useCallback(async (id) => {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveCachedProjects(next);
      return next;
    });
    try {
      const { error } = await supabase.from("projects").delete().eq("id", id);
      if (error && !error.message?.includes("does not exist")) toast.error(error.message);
    } catch {}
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
