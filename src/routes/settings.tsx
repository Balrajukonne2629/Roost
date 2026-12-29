import { Capacitor, registerPlugin } from "@capacitor/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useSessions } from "@/hooks/use-sessions";
import { useTeam } from "@/hooks/use-team";
import { buildSessionsCsv } from "@/lib/csv-export";
import {
  isOldPasswordLocked,
  MIN_PASSWORD_LENGTH,
  recordOldPasswordFailure,
} from "@/lib/password-flow";
import { useTheme } from "@/lib/theme";
import { openSafeExternalUrl, parseSafeHttpUrl } from "@/lib/safe-url";
import { APP_VERSION, isNewerVersion, type ReleaseInfo } from "@/lib/updates";

const studyExport = registerPlugin<{
  save(options: { csv: string }): Promise<{ cancelled?: boolean; downloads?: boolean }>;
}>("StudyExport");

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
});

function SettingsPage() {
  const { user, changePassword, signOut } = useAuth();
  const { team } = useTeam(user?.id, user?.email);
  const [exporting, setExporting] = useState(false);
  const { exportHistory } = useSessions(user?.id, team?.id);
  const { theme, toggle } = useTheme();

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwFailures, setPwFailures] = useState(0);
  const [lockedUntilMs, setLockedUntilMs] = useState<number | null>(null);
  const [latest, setLatest] = useState<ReleaseInfo | null>(null);
  const [checking, setChecking] = useState(false);

  const hasUpdate = latest ? isNewerVersion(latest.version, APP_VERSION) : false;

  async function handleCheckUpdates() {
    setChecking(true);
    try {
      const repoUrl = import.meta.env.VITE_RELEASES_MANIFEST_URL;
      if (!repoUrl) {
        setLatest({ version: APP_VERSION, notes: "Up to date (local build).", url: "" });
        toast.info(`Running v${APP_VERSION}`);
        return;
      }
      const res = await fetch(repoUrl);
      if (!res.ok) throw new Error(`Update check failed (${res.status})`);
      const data = (await res.json()) as ReleaseInfo;
      const safeUrl = data.url ? parseSafeHttpUrl(data.url) : "";
      if (data.url && !safeUrl) {
        toast.error("Update manifest returned an unsafe download URL");
      }
      setLatest({ ...data, url: safeUrl ?? "" });
      toast.success(
        isNewerVersion(data.version, APP_VERSION)
          ? `Update available: v${data.version}`
          : "You are on the latest version"
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not check updates");
    } finally {
      setChecking(false);
    }
  }

  async function handleExportCsv() {
    if (exporting) return;
    setExporting(true);
    try {
      const sessions = await exportHistory();
      const csv = buildSessionsCsv(sessions);
      if (Capacitor.getPlatform() === "android") {
        const result = await studyExport.save({ csv });
        if (!result.cancelled) {
          toast.success(`Saved ${sessions.length} session(s)${result.downloads ? " to Downloads" : ""}`);
        }
        return;
      }
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "roost-study-history.csv";
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.info("CSV download requested");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export study history");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className="page-heading">Settings</h1>
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">App version</h2>
            <p className="text-sm text-muted-foreground">Current: v{APP_VERSION}</p>
          </div>
          {hasUpdate && <Badge>Update: v{latest?.version}</Badge>}
        </div>
        {latest?.notes && <p className="text-xs text-muted-foreground">{latest.notes}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleCheckUpdates} disabled={checking}>
            {checking ? "Checking…" : "Check for updates"}
          </Button>
          {hasUpdate && latest?.url && (
            <Button
              onClick={() => {
                if (!openSafeExternalUrl(latest.url)) {
                  toast.error("Blocked unsafe update URL");
                }
              }}
            >
              Download update
            </Button>
          )}
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold">Appearance & Notifications</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={toggle}>
            Theme: {theme}
          </Button>
          <Button asChild variant="outline">
            <Link to="/notifications">Notification preferences</Link>
          </Button>
        </div>
      </section>

      {user && (
        <>
          <section className="space-y-3 rounded-xl border border-border bg-card p-5">
            <h2 className="text-base font-semibold">Data & Team</h2>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={exporting} onClick={handleExportCsv}>
                Export study history (CSV)
              </Button>
              <Button asChild variant="outline">
                <Link to={team ? "/team" : "/onboarding"}>
                  {team ? `Team: ${team.name}` : "Join or create team"}
                </Link>
              </Button>
            </div>
          </section>

          <form
            className="space-y-3 rounded-xl border border-border bg-card p-5"
            onSubmit={(e) => {
              e.preventDefault();
              const now = Date.now();
              if (isOldPasswordLocked(lockedUntilMs, now)) {
                const waitSec = Math.ceil((lockedUntilMs! - now) / 1000);
                toast.error(`Too many attempts. Wait ${waitSec}s.`);
                return;
              }
              if (newPassword !== confirmPassword) {
                toast.error("New passwords do not match");
                return;
              }
              void changePassword(oldPassword, newPassword)
                .then(() => {
                  toast.success("Password updated");
                  setOldPassword("");
                  setNewPassword("");
                  setConfirmPassword("");
                  setPwFailures(0);
                  setLockedUntilMs(null);
                })
                .catch((err) => {
                  if (err instanceof Error && err.message === "Old password incorrect") {
                    const next = recordOldPasswordFailure(pwFailures, Date.now());
                    setPwFailures(next.failures);
                    setLockedUntilMs(next.lockedUntilMs);
                  }
                  toast.error(err instanceof Error ? err.message : "Password update failed");
                });
            }}
          >
            <Label htmlFor="old-pw">Change password</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              <Input
                id="old-pw"
                type="password"
                required
                placeholder="Old password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
              />
              <Input
                id="new-pw"
                type="password"
                minLength={MIN_PASSWORD_LENGTH}
                required
                placeholder={`New password (min ${MIN_PASSWORD_LENGTH} chars)`}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <Input
                id="confirm-new-pw"
                type="password"
                minLength={MIN_PASSWORD_LENGTH}
                required
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            <Button type="submit">Update</Button>
          </form>

          <Button
            variant="destructive"
            className="w-full"
            onClick={() => void signOut().then(() => toast.success("Signed out"))}
          >
            Sign out
          </Button>
        </>
      )}
    </div>
  );
}
