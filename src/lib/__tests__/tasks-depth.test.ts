import { describe, expect, it } from "vitest";
import { groupTasksByProject, splitParentsAndSubtasks } from "../tasks-depth";

describe("tasks-depth helpers", () => {
  it("splitParentsAndSubtasks separates 1-level subtasks and computes done/total without mutating parent", () => {
    const rows = [
      { id: "p1", parent_id: null, project_id: null, status: "todo", scope: "team" },
      { id: "s1", parent_id: "p1", project_id: null, status: "done", scope: "team" },
      { id: "s2", parent_id: "p1", project_id: null, status: "done", scope: "team" },
      { id: "s3", parent_id: "p1", project_id: null, status: "todo", scope: "team" },
    ];
    const { parents, subtasksByParent, progressByParent } = splitParentsAndSubtasks(rows);
    expect(parents.map((p) => p.id)).toEqual(["p1"]);
    expect(subtasksByParent.get("p1")?.length).toBe(3);
    expect(progressByParent.get("p1")).toEqual({ done: 2, total: 3 });
    expect(parents[0].status).toBe("todo");
  });

  it("groupTasksByProject places named projects first and No project last", () => {
    const projects = [
      { id: "pr1", name: "Backend" },
      { id: "pr2", name: "Frontend" },
    ];
    const tasks = [
      { id: "t1", project_id: null },
      { id: "t2", project_id: "pr2" },
      { id: "t3", project_id: "pr1" },
    ];
    const groups = groupTasksByProject(tasks, projects);
    expect(groups.map((g) => g.project?.name ?? "No project")).toEqual([
      "Backend",
      "Frontend",
      "No project",
    ]);
    expect(groups[0].tasks.map((t) => t.id)).toEqual(["t3"]);
    expect(groups[1].tasks.map((t) => t.id)).toEqual(["t2"]);
    expect(groups[2].tasks.map((t) => t.id)).toEqual(["t1"]);
  });
});
