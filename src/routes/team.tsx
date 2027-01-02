import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { LiveStatusList } from "@/components/live-status";
import { MemberBadge } from "@/components/member-badge";
import { useAuth } from "@/hooks/use-auth";
import { sendAppEmail } from "@/hooks/use-email";
import { useLiveStatus } from "@/hooks/use-live-status";
import { useTeam } from "@/hooks/use-team";
import { useTeamProfiles } from "@/hooks/use-team-profiles";
import { getInitials } from "@/lib/avatar";

export const Route = createFileRoute("/team")({
  component: TeamPage,
});

function TeamPage() {
  const { user, loading } = useAuth();
  const {
    team,
    members,
    isAdmin,
    teamRequests,
    resetJoinCode,
    updateTeamName,
    reviewRequest,
    sendInvite,
    setMemberRole,
    removeMember,
    leaveTeam,
    softDeleteTeam,
  } = useTeam(user?.id, user?.email);
  const { getMember } = useTeamProfiles(team?.id, user?.id);
  const { rows: liveRows, nowMs: liveNowMs, isLoading: liveLoading, error: liveError } =
    useLiveStatus(team?.id);

  const [newName, setNewName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");

  if (loading) return <p role="status">Loading team…</p>;
  if (!user) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">Sign in to manage your team.</p>
        <Button asChild className="mt-3">
          <Link to="/auth">Sign in</Link>
        </Button>
      </div>
    );
  }

  if (!team) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">You are not in a team yet.</p>
        <Button asChild className="mt-3">
          <Link to="/onboarding">Create or join a team</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">{team.name}</h1>
            <p className="text-sm text-muted-foreground">
              ID: <code>{team.slug}</code> · Join code: <code>{team.join_code}</code>
            </p>
          </div>
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void resetJoinCode()
                  .then((code) => toast.success(`New join code: ${code}`))
                  .catch((e) => toast.error(e.message))
              }
            >
              Reset join code
            </Button>
          )}
        </div>

        {isAdmin && (
          <form
            className="flex gap-2 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              void updateTeamName(newName)
                .then(() => {
                  toast.success("Team name updated");
                  setNewName("");
                })
                .catch((err) => toast.error(err.message));
            }}
          >
            <Input
              placeholder="New team name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <Button type="submit" variant="outline">
              Rename
            </Button>
          </form>
        )}
      </section>

      {isAdmin && (
        <section className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">Invite by email</h2>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void sendInvite(inviteEmail)
                .then(async (invite) => {
                  const res = await sendAppEmail({ invite_id: invite.id });
                  if (res.sent) {
                    toast.success("Invite sent and emailed (expires in 14 days)");
                  } else {
                    toast.info(`Invite created. Email not sent: ${res.reason ?? "unavailable"}`);
                  }
                  setInviteEmail("");
                })
                .catch((err) => toast.error(err.message));
            }}
          >
            <Input
              type="email"
              required
              placeholder="teammate@university.edu"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
            <Button type="submit">Send invite</Button>
          </form>

          {teamRequests.length > 0 && (
            <div className="space-y-2 pt-3">
              <h3 className="text-sm font-medium">Pending join requests</h3>
              {teamRequests.map((req) => (
                <div key={req.id} className="flex items-center justify-between gap-2 text-sm">
                  <MemberBadge
                    member={{
                      displayName: req.display_name,
                      initials: getInitials(req.display_name),
                      avatarSrc: null,
                      isFormer: false,
                    }}
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() =>
                        void reviewRequest({ requestId: req.id, approve: true }).then(() =>
                          toast.success("Approved")
                        )
                      }
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void reviewRequest({ requestId: req.id, approve: false }).then(() =>
                          toast.success("Denied")
                        )
                      }
                    >
                      Deny
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold">Live status</h2>
        <LiveStatusList
          rows={liveRows}
          getMember={getMember}
          currentUserId={user.id}
          nowMs={liveNowMs}
          isLoading={liveLoading}
          error={liveError}
        />
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold">Members ({members.length})</h2>
        <div className="space-y-2">
          {members.map((m) => (
            <div key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex min-w-0 items-center gap-2">
                <MemberBadge
                  member={getMember(m.user_id)}
                  suffix={m.user_id === user.id ? "(You)" : undefined}
                />
                <Badge variant={m.role === "admin" ? "default" : "secondary"}>{m.role}</Badge>
              </div>
              {isAdmin && m.user_id !== user.id && (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void setMemberRole({
                        targetUserId: m.user_id,
                        role: m.role === "admin" ? "member" : "admin",
                      })
                        .then(() => toast.success("Role updated"))
                        .catch((err) => toast.error(err.message))
                    }
                  >
                    {m.role === "admin" ? "Demote" : "Make admin"}
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() =>
                      void removeMember(m.user_id)
                        .then(() => toast.success("Member removed"))
                        .catch((err) => toast.error(err.message))
                    }
                  >
                    Remove
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="outline" onClick={() => setLeaveOpen(true)}>
          Leave team
        </Button>
        {isAdmin && (
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            Delete team
          </Button>
        )}
      </div>

      <ResponsiveSheet
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title={`Leave ${team.name}?`}
        description="Your past study sessions stay readable in your personal history."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() =>
                void leaveTeam()
                  .then(() => {
                    setLeaveOpen(false);
                    toast.success("Left team");
                  })
                  .catch((err) => toast.error(err.message))
              }
            >
              Leave
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted-foreground">
          The last admin must promote another admin or delete the team before leaving.
        </p>
      </ResponsiveSheet>

      <ResponsiveSheet
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete team"
        description={`Type "${team.name}" to confirm. Hidden immediately; recoverable for 30 days.`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() =>
                void softDeleteTeam(deleteConfirm)
                  .then(() => {
                    setDeleteOpen(false);
                    toast.success("Team deleted");
                  })
                  .catch((err) => toast.error(err.message))
              }
            >
              Delete team
            </Button>
          </div>
        }
      >
        <div className="space-y-1.5">
          <Label htmlFor="del-confirm">Team name</Label>
          <Input
            id="del-confirm"
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder={team.name}
          />
        </div>
      </ResponsiveSheet>
    </div>
  );
}
