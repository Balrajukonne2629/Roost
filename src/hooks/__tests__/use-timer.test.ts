import { beforeEach, expect, it, vi } from "vitest";
import { useTimer } from "../use-timer";

const { sync, timer, device } = vi.hoisted(() => ({
  sync: vi.fn().mockResolvedValue(false),
  timer: { data: null, isSuccess: true, isFetching: false, dataUpdatedAt: 123 },
  device: { offline: false, local: false, pendingStop: false },
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({}),
  useMutation: () => ({}),
  useQuery: ({ queryKey }: { queryKey: string[] }) =>
    queryKey[0] === "timer-status" ? { data: device } : timer,
}));
vi.mock("@/lib/widget-bridge", () => ({ syncWidgetState: sync }));
vi.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: () => true,
  getSupabase: () => ({
    channel: () => ({ on: () => ({ subscribe: vi.fn() }) }),
    removeChannel: vi.fn(),
  }),
}));
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: (effect: () => void | (() => void)) => effect()?.(),
  useMemo: (compute: () => unknown) => compute(),
  useRef: (current: unknown) => ({ current }),
}));

beforeEach(() => {
  sync.mockClear();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", new EventTarget());
  return () => { vi.unstubAllGlobals(); };
});

it("sends confirmed idle even if the last membership disappeared first", () => {
  useTimer("qa", undefined);
  expect(sync).toHaveBeenCalledWith(null, { userId: "qa", teamId: "" }, 123);
});

it("does not clear the widget on an offline, pending or failed read", () => {
  device.offline = true;
  useTimer("qa", undefined);
  device.offline = false;
  timer.isFetching = true;
  useTimer("qa", undefined);
  timer.isFetching = false;
  timer.isSuccess = false;
  useTimer("qa", undefined);
  timer.isSuccess = true;
  expect(sync).not.toHaveBeenCalled();
});
