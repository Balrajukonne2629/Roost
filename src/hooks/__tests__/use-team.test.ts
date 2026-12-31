import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { useTeamSelection } from "../use-team";

const order = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: () => true,
  getSupabase: () => {
    const query = { select: () => query, eq: () => query, is: () => query, order };
    return { from: () => query };
  },
}));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({}) }));

const row = (id: string) => ({ team_id: id, team: { id, name: id } });
function setup() {
  const client = new QueryClient();
  const key = ["membership", "qa"];
  client.setQueryData(key, [row("A"), row("B")]);
  client.setQueryData(["preferred-team", "qa"], "B");
  function read() {
    let value!: ReturnType<typeof useTeamSelection>;
    function Probe() {
      value = useTeamSelection("qa");
      return null;
    }
    renderToString(createElement(QueryClientProvider, { client }, createElement(Probe)));
    return value;
  }
  return { key, client, read };
}

it("keeps the selected team and its screen on a failed refresh", async () => {
  const { key, client, read } = setup();
  order.mockResolvedValueOnce({ data: null, error: new Error("Network unavailable") });
  await read().refetch();
  expect(client.getQueryState(key)?.status).toBe("error");
  expect(read()).toMatchObject({ team: { id: "B" }, isSuccess: true, error: null });
});

it("uses only confirmed memberships after revocation and after losing the last team", async () => {
  const { read } = setup();
  expect(read().team?.id).toBe("B");
  order.mockResolvedValueOnce({ data: [row("A")], error: null });
  await read().refetch();
  expect(read().team?.id).toBe("A");
  order.mockResolvedValueOnce({ data: [], error: null });
  await read().refetch();
  expect(read()).toMatchObject({ team: null, teams: [], isSuccess: true });
});

it("surfaces an initial error when there is no previous membership snapshot", async () => {
  const { key, client, read } = setup();
  client.removeQueries({ queryKey: key });
  // Each server render mounts a new observer. Inspect the failure before a fresh retry.
  client.setQueryDefaults(key, { retryOnMount: false });
  order.mockResolvedValueOnce({ data: null, error: new Error("Failed") });
  await read().refetch();
  expect(client.getQueryState(key)?.status).toBe("error");
  expect(read().error?.message).toBe("Failed");
});
