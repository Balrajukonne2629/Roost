import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { flattenChronologicalPages, flattenPages, getNextCursor } from "@/lib/pagination";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

const OPEN_TASKS_LIMIT = 100;
const COMPLETED_PAGE_SIZE = 30;
const COMMENTS_PAGE_SIZE = 30;

export function useTasks(teamId: string | undefined, userId: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(teamId) && Boolean(userId);
  const [showCompleted, setShowCompleted] = useState(false);

  const query = useQuery({
    queryKey: ["tasks", teamId, userId],
    enabled,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("tasks")
        .select("*")
        .eq("team_id", teamId!)
        .or("status.neq.done,parent_id.not.is.null")
        .order("position", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(OPEN_TASKS_LIMIT);
      if (error) throw error;
      return data ?? [];
    },
  });

  const completedQuery = useInfiniteQuery({
    queryKey: ["tasks-completed", teamId, userId],
    enabled: enabled && showCompleted,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      let q = getSupabase()
        .from("tasks")
        .select("*")
        .eq("team_id", teamId!)
        .eq("status", "done")
        .order("created_at", { ascending: false })
        .limit(COMPLETED_PAGE_SIZE);
      if (pageParam) q = q.lt("created_at", pageParam);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (lastPage) =>
      getNextCursor(lastPage, COMPLETED_PAGE_SIZE, (r) => r.created_at),
  });

  const projectsQuery = useQuery({
    queryKey: ["projects", teamId, userId],
    enabled,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("projects")
        .select("*")
        .eq("team_id", teamId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const openTaskIds = (query.data ?? []).map((t) => t.id);
  const assigneesQuery = useQuery({
    queryKey: ["task-assignees", teamId, userId, openTaskIds],
    enabled: enabled && openTaskIds.length > 0,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("task_assignees")
        .select("*")
        .in("task_id", openTaskIds);
      if (error) throw error;
      const map = new Map<string, string[]>();
      for (const row of data ?? []) {
        const list = map.get(row.task_id) ?? [];
        list.push(row.user_id);
        map.set(row.task_id, list);
      }
      return map;
    },
  });

  const invalidateTasks = () => {
    void qc.invalidateQueries({ queryKey: ["tasks", teamId] });
    void qc.invalidateQueries({ queryKey: ["tasks-completed", teamId] });
    void qc.invalidateQueries({ queryKey: ["task-assignees", teamId] });
  };

  const createTask = useMutation({
    mutationFn: async (input: {
      title: string;
      scope: "personal" | "team";
      priority: "low" | "medium" | "high";
      notes?: string;
      dueDate?: string | null;
      projectId?: string | null;
      parentId?: string | null;
      assigneeIds?: string[];
    }) => {
      if (!teamId || !userId) throw new Error("Team and user required");
      const nextPos = (query.data?.length ?? 0) + 1;
      const { data, error } = await getSupabase()
        .from("tasks")
        .insert({
          team_id: teamId,
          creator_id: userId,
          scope: input.scope,
          title: input.title.trim(),
          priority: input.priority,
          notes: input.notes?.trim() ?? "",
          due_date: input.dueDate ? new Date(input.dueDate).toISOString() : null,
          project_id: input.scope === "team" ? (input.projectId ?? null) : null,
          parent_id: input.parentId ?? null,
          position: nextPos,
        })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Task insert affected 0 rows");
      const created = data[0];
      if (input.scope === "team" && input.assigneeIds && input.assigneeIds.length > 0) {
        const { error: aErr } = await getSupabase()
          .from("task_assignees")
          .insert(input.assigneeIds.map((uid) => ({ task_id: created.id, user_id: uid })));
        if (aErr) throw aErr;
      }
      return created;
    },
    onSuccess: invalidateTasks,
  });

  const updateTask = useMutation({
    mutationFn: async (input: {
      id: string;
      status?: "todo" | "in_progress" | "done";
      progress?: number;
      position?: number;
      title?: string;
      project_id?: string | null;
    }) => {
      const { id, ...patch } = input;
      const { data, error } = await getSupabase()
        .from("tasks")
        .update(patch)
        .eq("id", id)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Task update affected 0 rows");
      return data[0];
    },
    onSuccess: invalidateTasks,
  });

  const deleteTask = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await getSupabase().from("tasks").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Task delete affected 0 rows");
      return data[0];
    },
    onSuccess: invalidateTasks,
  });

  const setTaskAssignees = useMutation({
    mutationFn: async ({ taskId, userIds }: { taskId: string; userIds: string[] }) => {
      const current = new Set(assigneesQuery.data?.get(taskId) ?? []);
      const next = new Set(userIds);
      const toAdd = [...next].filter((id) => !current.has(id));
      const toRemove = [...current].filter((id) => !next.has(id));
      if (toAdd.length > 0) {
        const { error } = await getSupabase()
          .from("task_assignees")
          .insert(toAdd.map((uid) => ({ task_id: taskId, user_id: uid })));
        if (error) throw error;
      }
      if (toRemove.length > 0) {
        const { error } = await getSupabase()
          .from("task_assignees")
          .delete()
          .eq("task_id", taskId)
          .in("user_id", toRemove);
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["task-assignees", teamId] }),
  });

  const createProject = useMutation({
    mutationFn: async (name: string) => {
      if (!teamId || !userId) throw new Error("Team and user required");
      const { data, error } = await getSupabase()
        .from("projects")
        .insert({ team_id: teamId, created_by: userId, name: name.trim() })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Project insert affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects", teamId] }),
  });

  const renameProject = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { data, error } = await getSupabase()
        .from("projects")
        .update({ name: name.trim() })
        .eq("id", id)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Project update affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects", teamId] }),
  });

  function loadCompleted() {
    if (!showCompleted) {
      setShowCompleted(true);
      return;
    }
    return completedQuery.fetchNextPage();
  }

  return {
    tasks: query.data ?? [],
    completedTasks: flattenPages(completedQuery.data?.pages),
    projects: projectsQuery.data ?? [],
    assigneesByTask: assigneesQuery.data ?? new Map<string, string[]>(),
    showCompleted,
    hasMoreCompleted: showCompleted ? completedQuery.hasNextPage : true,
    isFetchingCompleted: completedQuery.isFetching || completedQuery.isFetchingNextPage,
    loadCompleted,
    isLoading: query.isLoading,
    createTask: createTask.mutateAsync,
    updateTask: updateTask.mutateAsync,
    deleteTask: deleteTask.mutateAsync,
    setTaskAssignees: setTaskAssignees.mutateAsync,
    createProject: createProject.mutateAsync,
    renameProject: renameProject.mutateAsync,
  };
}

export function useTaskComments(
  taskId: string | undefined,
  teamId: string | undefined,
  userId: string | undefined
) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(taskId) && Boolean(teamId);

  const query = useInfiniteQuery({
    queryKey: ["task-comments", teamId, userId, taskId],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      let q = getSupabase()
        .from("task_comments")
        .select("*")
        .eq("task_id", taskId!)
        .order("created_at", { ascending: false })
        .limit(COMMENTS_PAGE_SIZE);
      if (pageParam) q = q.lt("created_at", pageParam);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (lastPage) =>
      getNextCursor(lastPage, COMMENTS_PAGE_SIZE, (r) => r.created_at),
  });

  const addComment = useMutation({
    mutationFn: async (body: string) => {
      if (!taskId || !teamId || !userId) throw new Error("Task, team, and user required");
      const { data, error } = await getSupabase()
        .from("task_comments")
        .insert({ task_id: taskId, team_id: teamId, user_id: userId, body: body.trim() })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Comment insert affected 0 rows");
      return data[0];
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["task-comments", teamId, userId, taskId] }),
  });

  return {
    comments: flattenChronologicalPages(query.data?.pages),
    hasOlder: query.hasNextPage,
    isFetchingOlder: query.isFetchingNextPage,
    loadOlder: () => query.fetchNextPage(),
    isLoading: query.isLoading,
    addComment: addComment.mutateAsync,
  };
}
