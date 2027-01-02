import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { useActivities } from "../use-activities";

const from = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ from }),
  isSupabaseConfigured: () => true,
}));

function staleList(code = "23505") {
  const client = new QueryClient();
  const key = ["activities", "team-a"];
  client.setQueryData(key, []);
  const insert = vi.fn(() => ({
    select: async () => ({ data: null, error: { code, message: "Insert failed" } }),
  }));
  const lookup = { eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn() };
  from.mockReset().mockReturnValue({ insert, select: () => lookup });
  let create!: ReturnType<typeof useActivities>["createOrFindActivity"];
  function Probe() {
    create = useActivities("team-a", "user-a").createOrFindActivity;
    return null;
  }
  renderToString(createElement(QueryClientProvider, { client }, createElement(Probe)));
  return { client, key, create, insert, lookup };
}

it("recovers a duplicate from the same team and invalidates the stale activity list", async () => {
  const { client, key, create, insert, lookup } = staleList();
  const row = { id: "existing", team_id: "team-a", name: "QA Sync", normalized_key: "qa sync" };
  lookup.maybeSingle.mockResolvedValue({ data: row, error: null });

  await expect(create("  QA   SYNC ")).resolves.toEqual(row);
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ normalized_key: "qa sync" }));
  expect(lookup.eq.mock.calls).toEqual([["team_id", "team-a"], ["normalized_key", "qa sync"]]);
  expect(client.getQueryState(key)?.isInvalidated).toBe(true);
});

it("reports an error if the conflicting activity is not visible", async () => {
  const { create, lookup } = staleList();
  lookup.maybeSingle.mockResolvedValue({ data: null, error: null });
  await expect(create("QA-Sync")).rejects.toThrow("Insert failed");
});

it("propagates a failed lookup", async () => {
  const { create, lookup } = staleList();
  lookup.maybeSingle.mockResolvedValue({ data: null, error: new Error("Lookup failed") });
  await expect(create("QA-Sync")).rejects.toThrow("Lookup failed");
});

it("does not retry other insert errors", async () => {
  const { create, lookup } = staleList("42501");
  await expect(create("QA-Sync")).rejects.toMatchObject({ code: "42501" });
  expect(lookup.eq).not.toHaveBeenCalled();
});
