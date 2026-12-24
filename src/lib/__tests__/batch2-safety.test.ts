import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { handleAuthSessionChange } from "@/hooks/use-auth";
import {
  resetTeamCaches,
  selectedMembership,
  shouldFetchMyInvites,
  TEAM_SCOPED_QUERY_ROOTS,
} from "@/hooks/use-team";
import { parseSafeHttpUrl } from "@/lib/safe-url";
import { pendingStopMatchesOwner } from "@/lib/widget-bridge";

describe("active team selection", () => {
  const alpha = { team_id: "alpha", role: "admin" };
  const bravo = { team_id: "bravo", role: "member" };

  it("uses the role of the selected team when multiple memberships exist", () => {
    expect(selectedMembership([alpha, bravo], "bravo")).toEqual(bravo);
    expect(selectedMembership([alpha, bravo], "alpha")).toEqual(alpha);
  });

  it("falls back to a current membership after removal or an invalid preference", () => {
    expect(selectedMembership([bravo], "alpha")).toEqual(bravo);
    expect(selectedMembership([alpha, bravo], null)).toEqual(alpha);
    expect(selectedMembership([bravo], "unknown")).toEqual(bravo);
  });

  it("cannot restore a team with a preference alone", () => {
    expect(selectedMembership([], "alpha")).toBeNull();
  });
});

describe("Batch 2: safe-url (#8)", () => {
  it("allows http and https URLs", () => {
    expect(parseSafeHttpUrl("https://example.com/docs?a=1")).toBe("https://example.com/docs?a=1");
    expect(parseSafeHttpUrl("  http://example.com  ")).toBe("http://example.com/");
  });

  it("rejects dangerous or invalid URL schemes", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "ftp://example.com/a",
      "not a url",
      "",
    ]) {
      expect(parseSafeHttpUrl(bad)).toBeNull();
    }
  });
});

describe("Batch 2: auth cache clear (#4)", () => {
  it("clears queryClient and signed URL cache on SIGNED_OUT", () => {
    const qc = new QueryClient();
    qc.setQueryData(["tasks", "team-1", "user-a"], [{ id: "t1" }]);
    qc.setQueryData(["profile", "user-a"], { id: "user-a" });
    const clearSigned = vi.fn();

    const next = handleAuthSessionChange("SIGNED_OUT", "user-a", null, qc, clearSigned);

    expect(next).toBeNull();
    expect(qc.getQueryCache().getAll()).toHaveLength(0);
    expect(clearSigned).toHaveBeenCalledTimes(1);
  });

  it("clears caches when switching from user A to user B", () => {
    const qc = new QueryClient();
    qc.setQueryData(["calendar-events", "team-1", "user-a"], [{ id: "e1" }]);
    const clearSigned = vi.fn();

    const next = handleAuthSessionChange("SIGNED_IN", "user-a", "user-b", qc, clearSigned);

    expect(next).toBe("user-b");
    expect(qc.getQueryCache().getAll()).toHaveLength(0);
    expect(clearSigned).toHaveBeenCalledTimes(1);
  });

  it("keeps cache on token refresh for the same user", () => {
    const qc = new QueryClient();
    qc.setQueryData(["tasks", "team-1", "user-a"], [{ id: "t1" }]);
    const clearSigned = vi.fn();

    const next = handleAuthSessionChange("TOKEN_REFRESHED", "user-a", "user-a", qc, clearSigned);

    expect(next).toBe("user-a");
    expect(qc.getQueryCache().getAll()).toHaveLength(1);
    expect(clearSigned).not.toHaveBeenCalled();
  });
});

describe("Batch 2: myInvitesQuery gating (#6)", () => {
  it("stays disabled while membershipQuery has not succeeded", () => {
    expect(
      shouldFetchMyInvites({
        enabled: true,
        membershipSuccess: false,
        teamId: undefined,
        userEmail: "alice@example.com",
      })
    ).toBe(false);
  });

  it("enables only when membership succeeded, user has no team, and email is present", () => {
    expect(
      shouldFetchMyInvites({
        enabled: true,
        membershipSuccess: true,
        teamId: undefined,
        userEmail: "alice@example.com",
      })
    ).toBe(true);
    expect(
      shouldFetchMyInvites({
        enabled: true,
        membershipSuccess: true,
        teamId: "team-1",
        userEmail: "alice@example.com",
      })
    ).toBe(false);
    expect(
      shouldFetchMyInvites({
        enabled: true,
        membershipSuccess: true,
        teamId: undefined,
        userEmail: "   ",
      })
    ).toBe(false);
  });
});

describe("Batch 2: widget pending stop ownership (#7)", () => {
  it("matches only when both user_id and team_id match current session", () => {
    const stop = { user_id: "user-a", team_id: "team-1" };
    expect(pendingStopMatchesOwner(stop, { userId: "user-a", teamId: "team-1" })).toBe(true);
    expect(pendingStopMatchesOwner(stop, { userId: "user-b", teamId: "team-1" })).toBe(false);
    expect(pendingStopMatchesOwner(stop, { userId: "user-a", teamId: "team-2" })).toBe(false);
    expect(
      pendingStopMatchesOwner({ user_id: undefined, team_id: undefined }, { userId: "user-a", teamId: "team-1" })
    ).toBe(false);
    expect(
      pendingStopMatchesOwner({ user_id: "", team_id: "team-1" }, { userId: "user-a", teamId: "team-1" })
    ).toBe(false);
  });
});

describe("Batch 2: team cache reset/invalidation (#34)", () => {
  it("removes all team-scoped caches on leave/delete and invalidates membership keys", async () => {
    const qc = new QueryClient();
    for (const root of TEAM_SCOPED_QUERY_ROOTS) {
      qc.setQueryData([root, "team-1"], { cached: true });
    }
    qc.setQueryData(["membership", "user-a"], { team_id: "team-1" });
    qc.setQueryData(["study-sessions", "user-a"], [{ id: "s1" }]);
    const clearSigned = vi.fn();

    await resetTeamCaches(qc, {
      mode: "remove",
      userId: "user-a",
      userEmail: "alice@example.com",
      clearSignedUrls: clearSigned,
    });

    for (const root of TEAM_SCOPED_QUERY_ROOTS) {
      expect(qc.getQueryData([root, "team-1"])).toBeUndefined();
    }
    expect(qc.getQueryData(["study-sessions", "user-a"])).toEqual([{ id: "s1" }]);
    expect(clearSigned).toHaveBeenCalledTimes(1);
    expect(qc.getQueryState(["membership", "user-a"])?.isInvalidated).toBe(true);
  });

  it("invalidates all team-scoped caches on join/switch", async () => {
    const qc = new QueryClient();
    for (const root of TEAM_SCOPED_QUERY_ROOTS) {
      qc.setQueryData([root, "team-1"], { cached: true });
    }
    const clearSigned = vi.fn();

    await resetTeamCaches(qc, {
      mode: "invalidate",
      userId: "user-a",
      userEmail: "alice@example.com",
      clearSignedUrls: clearSigned,
    });

    for (const root of TEAM_SCOPED_QUERY_ROOTS) {
      expect(qc.getQueryState([root, "team-1"])?.isInvalidated).toBe(true);
    }
    expect(clearSigned).toHaveBeenCalledTimes(1);
  });
});
