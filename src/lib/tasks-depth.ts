export interface TaskDepthItem {
  id: string;
  parent_id: string | null;
  project_id: string | null;
  status: string;
  scope: string;
}

export function splitParentsAndSubtasks<T extends TaskDepthItem>(rows: readonly T[]) {
  const parents: T[] = [];
  const subtasksByParent = new Map<string, T[]>();

  for (const row of rows) {
    if (row.parent_id) {
      const list = subtasksByParent.get(row.parent_id) ?? [];
      list.push(row);
      subtasksByParent.set(row.parent_id, list);
    } else {
      parents.push(row);
    }
  }

  const progressByParent = new Map<string, { done: number; total: number }>();
  for (const [parentId, subs] of subtasksByParent) {
    const done = subs.filter((s) => s.status === "done").length;
    progressByParent.set(parentId, { done, total: subs.length });
  }

  return { parents, subtasksByParent, progressByParent };
}

export function groupTasksByProject<
  T extends { project_id: string | null },
  P extends { id: string; name: string },
>(tasks: readonly T[], projects: readonly P[]): Array<{ project: P | null; tasks: T[] }> {
  const byProject = new Map<string | null, T[]>();
  for (const p of projects) byProject.set(p.id, []);
  byProject.set(null, []);

  for (const t of tasks) {
    const key = t.project_id && byProject.has(t.project_id) ? t.project_id : null;
    byProject.get(key)!.push(t);
  }

  const groups: Array<{ project: P | null; tasks: T[] }> = [];
  for (const p of projects) {
    groups.push({ project: p, tasks: byProject.get(p.id) ?? [] });
  }
  const unassigned = byProject.get(null) ?? [];
  if (unassigned.length > 0 || projects.length === 0) {
    groups.push({ project: null, tasks: unassigned });
  }
  return groups;
}
