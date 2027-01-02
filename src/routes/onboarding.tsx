import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useTeam } from "@/hooks/use-team";

export const Route = createFileRoute("/onboarding")({
  component: OnboardingPage,
});

function OnboardingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const {
    team,
    myPendingRequest,
    myInvites,
    createTeam,
    requestJoin,
    cancelRequest,
    acceptInvite,
    declineInvite,
  } = useTeam(user?.id, user?.email);

  const [teamName, setTeamName] = useState("");
  const [teamSlug, setTeamSlug] = useState("");
  const [joinCode, setJoinCode] = useState("");

  if (!user) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">Sign in to create or join a team.</p>
        <Button asChild className="mt-3">
          <Link to="/auth">Sign in</Link>
        </Button>
      </div>
    );
  }

  if (team) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm">
          You are a member of <strong>{team.name}</strong>.
        </p>
        <Button asChild className="mt-3">
          <Link to="/team">Open team</Link>
        </Button>
      </div>
    );
  }

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createTeam({ name: teamName, slug: teamSlug });
      toast.success("Team created");
      void navigate({ to: "/team" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create team");
    }
  }

  async function onJoin(e: React.FormEvent) {
    e.preventDefault();
    try {
      await requestJoin(joinCode);
      toast.success("Join request sent");
      setJoinCode("");
    } catch {
      toast.error("Could not send the request. Check the join code and try again.");
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <h1 className="page-heading">Team onboarding</h1>
      {myInvites.length > 0 && (
        <section className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">Pending invites</h2>
          {myInvites.map((inv) => (
            <div key={inv.id} className="flex items-center justify-between gap-2 text-sm">
              <span>Team invite</span>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void acceptInvite(inv.id).then(() => toast.success("Joined team"))}>
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void declineInvite(inv.id).then(() => toast.success("Invite declined"))}
                >
                  Decline
                </Button>
              </div>
            </div>
          ))}
        </section>
      )}

      {myPendingRequest ? (
        <section className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">Waiting for approval</h2>
          <p className="text-sm text-muted-foreground">
            Your join request is pending admin approval.
          </p>
          <Button
            variant="outline"
            onClick={() =>
              void cancelRequest(myPendingRequest.id).then(() => toast.success("Request cancelled"))
            }
          >
            Cancel request
          </Button>
        </section>
      ) : (
        <form onSubmit={onJoin} className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">Join a team</h2>
          <div className="space-y-1.5">
            <Label htmlFor="join-code">Join code</Label>
            <Input
              id="join-code"
              required
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="A1B2C3D4"
            />
          </div>
          <Button type="submit">Request to join</Button>
        </form>
      )}

      <form onSubmit={onCreate} className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold">Create a new team</h2>
        <div className="space-y-1.5">
          <Label htmlFor="t-name">Team name</Label>
          <Input
            id="t-name"
            required
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder="CS Sem 6"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="t-slug">Team ID (3-30 lowercase letters, digits, dashes)</Label>
          <Input
            id="t-slug"
            required
            pattern="[a-z0-9\-]{3,30}"
            value={teamSlug}
            onChange={(e) => setTeamSlug(e.target.value.toLowerCase())}
            placeholder="cs-sem-6"
          />
        </div>
        <Button type="submit">Create team</Button>
      </form>

      <div className="text-center text-sm">
        <Link to="/history" className="text-primary underline-offset-4 hover:underline">
          View your past study history (read-only)
        </Link>
      </div>
    </div>
  );
}
