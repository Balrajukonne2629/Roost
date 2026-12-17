import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";

export function useTeam(userId: string | undefined, userEmail: string | undefined) {
  const qc = useQueryClient();
  const enabled = isSupabaseConfigured() && Boolean(userId);

  const membershipQuery = useQuery({
    queryKey: ["membership", userId],
    enabled,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("team_members")
        .select("*")
        .eq("user_id", userId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const teamId = membershipQuery.data?.team_id;

  const teamQuery = useQuery({
    queryKey: ["team", teamId],
    enabled: enabled && Boolean(teamId),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("teams")
        .select("*")
        .eq("id", teamId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const membersQuery = useQuery({
    queryKey: ["team-members", teamId],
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
    enabled: enabled && !teamId,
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
    queryKey: ["my-invites", userEmail],
    enabled: enabled && !teamId && Boolean(userEmail),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("invites")
        .select("*")
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const isAdmin = membershipQuery.data?.role === "admin";

  const teamRequestsQuery = useQuery({
    queryKey: ["team-join-requests", teamId],
    enabled: enabled && Boolean(teamId) && isAdmin,
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("get_pending_join_requests", {
        p_team_id: teamId!,
      });
      if (error) throw error;
      return data ?? [];
    },
  });

  const invalidateAll = async () => {
    await qc.invalidateQueries({ queryKey: ["membership", userId] });
    await qc.invalidateQueries({ queryKey: ["team"] });
    await qc.invalidateQueries({ queryKey: ["team-members"] });
    await qc.invalidateQueries({ queryKey: ["team-profiles"] });
    await qc.invalidateQueries({ queryKey: ["my-join-request", userId] });
    await qc.invalidateQueries({ queryKey: ["my-invites", userEmail] });
    await qc.invalidateQueries({ queryKey: ["team-join-requests"] });
  };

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
      const { error } = await getSupabase().rpc("leave_team");
      if (error) throw error;
    },
    onSuccess: invalidateAll,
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
    onSuccess: invalidateAll,
  });

  return {
    membership: membershipQuery.data ?? null,
    team: teamQuery.data ?? null,
    members: membersQuery.data ?? [],
    isAdmin,
    myPendingRequest: myPendingRequestQuery.data ?? null,
    myInvites: myInvitesQuery.data ?? [],
    teamRequests: teamRequestsQuery.data ?? [],
    isLoading: membershipQuery.isLoading || teamQuery.isLoading,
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
