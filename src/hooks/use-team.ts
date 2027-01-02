import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useEffect, useRef } from "react";
import { clearSignedUrlCache } from "@/hooks/use-team-profiles";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export const TEAM_SCOPED_QUERY_ROOTS = [
  "team",
  "team-members",
  "team-profiles",
  "team-join-requests",
  "activities",
  "calendar-events",
  "chat-messages",
  "announcements",
  "team-goal",
  "live-status",
  "tasks",
  "tasks-completed",
  "projects",
  "task-assignees",
  "task-comments",
  "team-analytics",
  "team-feed",
  "session-events",
  "vault-items",
  "search",
  "search-item",
] as const;

export function shouldFetchMyInvites(args: {
  enabled: boolean;
  membershipSuccess: boolean;
  teamId: string | undefined;
  userEmail: string | undefined;
}): boolean {
  return args.enabled && args.membershipSuccess && !args.teamId && Boolean(args.userEmail?.trim());
}

export async function resetTeamCaches(
  qc: QueryClient,
  opts: {
    mode: "invalidate" | "remove";
    userId: string | undefined;
    userEmail: string | undefined;
    clearSignedUrls?: () => void;
  }
) {
  if (opts.mode === "remove") {
    for (const root of TEAM_SCOPED_QUERY_ROOTS) {
      qc.removeQueries({ queryKey: [root] });
    }
  } else {
    await Promise.all(
      TEAM_SCOPED_QUERY_ROOTS.map((root) => qc.invalidateQueries({ queryKey: [root] }))
    );
  }
  opts.clearSignedUrls?.();
  await Promise.all([
    qc.invalidateQueries({ queryKey: ["membership", opts.userId] }),
    qc.invalidateQueries({ queryKey: ["my-join-request", opts.userId] }),
    qc.invalidateQueries({ queryKey: ["my-invites", opts.userId, opts.userEmail] }),
  ]);
}

export function selectedMembership<T extends { team_id: string }>(rows: T[], preferred: string | null) {
  return rows.find(row => row.team_id === preferred) ?? rows[0] ?? null;
}

export function useTeamSelection(userId: string | undefined) {
  const qc = useQueryClient();
  const router = useRouter();
  const enabled = isSupabaseConfigured() && Boolean(userId);
  const preferenceKey = ["preferred-team", userId];
  const storageKey = "roost:preferred-team:" + userId;
  // This device preference never supplies membership or permissions.
  const readPreference = () => {
    try {
      return userId ? localStorage.getItem(storageKey) : null;
    } catch {
      return null;
    }
  };
  const preference = useQuery({
    queryKey: preferenceKey,
    queryFn: readPreference,
    initialData: readPreference,
    staleTime: Infinity,
  });
  const membershipQuery = useQuery({
    queryKey: ["membership", userId],
    enabled,
    retry: false,
    networkMode: "online",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("team_members")
        .select("*,team:teams!inner(*)")
        .eq("user_id", userId!)
        .is("team.deleted_at", null)
        .order("team_id");
      if (error) throw error;
      return data.sort((a, b) => a.team.name.localeCompare(b.team.name));
    },
  });
  // React Query handles visibilitychange and reconnect. Native resume can precede visibility.
  const refresh = membershipQuery.refetch;
  useEffect(() => {
    if (!enabled || !Capacitor.isNativePlatform()) return;
    const listener = App.addListener("resume", () => {
      if (navigator.onLine) void refresh({ cancelRefetch: false });
    });
    return () => { void listener.then(handle => handle.remove()); };
  }, [enabled, refresh, userId]);

  const previous = useRef<{ userId: string; ids: string[] } | null>(null);
  const data = membershipQuery.data;
  useEffect(() => {
    if (!userId || !data) {
      previous.current = null;
      return;
    }
    const prior = previous.current;
    const ids = data.map(row => row.team_id);
    previous.current = { userId, ids };
    if (prior?.userId !== userId) return;
    const revoked = prior.ids.filter(id => !ids.includes(id));
    if (!revoked.length) return;
    for (const id of revoked) {
      for (const root of TEAM_SCOPED_QUERY_ROOTS) qc.removeQueries({ queryKey: [root, id] });
    }
    clearSignedUrlCache();
    if (!ids.length && router.latestLocation.pathname !== "/onboarding") {
      void router.navigate({ to: "/onboarding", replace: true });
    }
  }, [data, qc, router, userId]);

  const rows = data ?? [];
  const membership = selectedMembership(rows, preference.data);
  const selectTeam = (id: string) => {
    if (!userId || !rows.some(row => row.team_id === id)) return;
    qc.setQueryData(preferenceKey, id);
    try {
      localStorage.setItem(storageKey, id);
    } catch {
      // Keep the in-memory selection when browser storage is disabled.
    }
  };
  return {
    membership, team: membership?.team ?? null, teams: rows.map(row => row.team), selectTeam,
    // A refresh error is not evidence that access was revoked.
    isLoading: membershipQuery.isLoading, isSuccess: data !== undefined,
    error: data === undefined ? membershipQuery.error : null, refetch: refresh,
  };
}

export function useTeam(userId: string | undefined, userEmail: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(userId);
  const normalizedEmail = userEmail?.trim().toLowerCase();
  const selection = useTeamSelection(userId);
  const teamId = selection.team?.id;

  const membersQuery = useQuery({
    queryKey: ["team-members", teamId, userId],
    enabled: enabled && Boolean(teamId),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("team_members")
        .select("*")
        .eq("team_id", teamId!)
        .order("joined_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const myPendingRequestQuery = useQuery({
    queryKey: ["my-join-request", userId],
    enabled: enabled && selection.isSuccess && !teamId,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("join_requests")
        .select("*")
        .eq("user_id", userId!)
        .eq("status", "pending")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const myInvitesQuery = useQuery({
    queryKey: ["my-invites", userId, normalizedEmail],
    enabled: shouldFetchMyInvites({
      enabled,
      membershipSuccess: selection.isSuccess,
      teamId,
      userEmail: normalizedEmail,
    }),
    queryFn: async () => {
      const pattern = normalizedEmail!.replace(/[\\%_]/g, "\\$&");
      const { data, error } = await getSupabase()
        .from("invites")
        .select("*")
        .eq("status", "pending")
        .ilike("email", pattern)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).filter((inv) => inv.email.toLowerCase() === normalizedEmail);
    },
  });

  const isAdmin = selection.membership?.role === "admin";

  const teamRequestsQuery = useQuery({
    queryKey: ["team-join-requests", teamId, userId],
    enabled: enabled && Boolean(teamId) && isAdmin,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("get_pending_join_requests", {
        p_team_id: teamId!,
      });
      if (error) throw error;
      return data ?? [];
    },
  });

  const invalidateAll = () =>
    resetTeamCaches(qc, {
      mode: "invalidate",
      userId,
      userEmail: normalizedEmail,
      clearSignedUrls: clearSignedUrlCache,
    });

  const clearTeamAndInvalidate = () =>
    resetTeamCaches(qc, {
      mode: "remove",
      userId,
      userEmail: normalizedEmail,
      clearSignedUrls: clearSignedUrlCache,
    });

  const createTeam = useMutation({
    mutationFn: async ({ name, slug }: { name: string; slug: string }) => {
      const { data, error } = await getSupabase().rpc("create_team", {
        p_name: name,
        p_slug: slug,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: invalidateAll,
  });

  const requestJoin = useMutation({
    mutationFn: async (identifier: string) => {
      const { data, error } = await getSupabase().rpc("request_to_join_team", {
        p_identifier: identifier,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: invalidateAll,
  });

  const cancelRequest = useMutation({
    mutationFn: async (requestId: string) => {
      const { data, error } = await getSupabase()
        .from("join_requests")
        .update({ status: "cancelled" })
        .eq("id", requestId)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("No pending request was cancelled");
      return data[0];
    },
    onSuccess: invalidateAll,
  });

  const reviewRequest = useMutation({
    mutationFn: async ({ requestId, approve }: { requestId: string; approve: boolean }) => {
      const { data, error } = await getSupabase().rpc("review_join_request", {
        p_request_id: requestId,
        p_approve: approve,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: invalidateAll,
  });

  const sendInvite = useMutation({
    mutationFn: async (email: string) => {
      if (!teamId || !userId) throw new Error("No active team");
      const { data, error } = await getSupabase()
        .from("invites")
        .insert({ team_id: teamId, email: email.trim().toLowerCase(), invited_by: userId })
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Invite was not created");
      return data[0];
    },
    onSuccess: invalidateAll,
  });

  const acceptInvite = useMutation({
    mutationFn: async (inviteId: string) => {
      const { data, error } = await getSupabase().rpc("accept_invite", { p_invite_id: inviteId });
      if (error) throw error;
      return data;
    },
    onSuccess: invalidateAll,
  });

  const declineInvite = useMutation({
    mutationFn: async (inviteId: string) => {
      const { data, error } = await getSupabase()
        .from("invites")
        .update({ status: "declined" })
        .eq("id", inviteId)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Invite was not declined");
      return data[0];
    },
    onSuccess: invalidateAll,
  });

  const resetJoinCode = useMutation({
    mutationFn: async () => {
      if (!teamId) throw new Error("No active team");
      const { data, error } = await getSupabase().rpc("reset_join_code", { p_team_id: teamId });
      if (error) throw error;
      return data;
    },
    onSuccess: invalidateAll,
  });

  const updateTeamName = useMutation({
    mutationFn: async (name: string) => {
      if (!teamId) throw new Error("No active team");
      const { data, error } = await getSupabase()
        .from("teams")
        .update({ name: name.trim() })
        .eq("id", teamId)
        .select("*");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Team name update affected 0 rows");
      return data[0];
    },
    onSuccess: invalidateAll,
  });

  const setMemberRole = useMutation({
    mutationFn: async ({ targetUserId, role }: { targetUserId: string; role: "member" | "admin" }) => {
      if (!teamId) throw new Error("No active team");
      const { error } = await getSupabase().rpc("set_member_role", {
        p_team_id: teamId,
        p_user_id: targetUserId,
        p_role: role,
      });
      if (error) throw error;
    },
    onSuccess: invalidateAll,
  });

  const removeMember = useMutation({
    mutationFn: async (targetUserId: string) => {
      if (!teamId) throw new Error("No active team");
      const { error } = await getSupabase().rpc("remove_team_member", {
        p_team_id: teamId,
        p_user_id: targetUserId,
      });
      if (error) throw error;
    },
    onSuccess: invalidateAll,
  });

  const leaveTeam = useMutation({
    mutationFn: async () => {
      if (!teamId) throw new Error("No active team");
      const { error } = await getSupabase().rpc("leave_team", { p_team_id: teamId });
      if (error) throw error;
    },
    onSuccess: clearTeamAndInvalidate,
  });

  const softDeleteTeam = useMutation({
    mutationFn: async (confirmName: string) => {
      if (!teamId) throw new Error("No active team");
      const { error } = await getSupabase().rpc("soft_delete_team", {
        p_team_id: teamId,
        p_confirm_name: confirmName,
      });
      if (error) throw error;
    },
    onSuccess: clearTeamAndInvalidate,
  });

  return {
    membership: selection.membership,
    team: selection.team,
    members: membersQuery.data ?? [],
    isAdmin,
    myPendingRequest: myPendingRequestQuery.data ?? null,
    myInvites: myInvitesQuery.data ?? [],
    teamRequests: teamRequestsQuery.data ?? [],
    isLoading: selection.isLoading,
    createTeam: createTeam.mutateAsync,
    requestJoin: requestJoin.mutateAsync,
    cancelRequest: cancelRequest.mutateAsync,
    reviewRequest: reviewRequest.mutateAsync,
    sendInvite: sendInvite.mutateAsync,
    acceptInvite: acceptInvite.mutateAsync,
    declineInvite: declineInvite.mutateAsync,
    resetJoinCode: resetJoinCode.mutateAsync,
    updateTeamName: updateTeamName.mutateAsync,
    setMemberRole: setMemberRole.mutateAsync,
    removeMember: removeMember.mutateAsync,
    leaveTeam: leaveTeam.mutateAsync,
    softDeleteTeam: softDeleteTeam.mutateAsync,
  };
}
