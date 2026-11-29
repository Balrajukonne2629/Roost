import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Moon, Sun, LogOut, Save, Upload, Bell, BellOff, RotateCw, ExternalLink, ShieldAlert, HardDrive, Info, Sparkles, RefreshCw, CheckCircle2, AlertCircle, WifiOff, HelpCircle } from "lucide-react";
import { toast } from "sonner";
import { colorForId, initialsFromName } from "@/lib/auth";
import { Switch } from "@/components/ui/switch";
import { notificationPreferencesService, type NotificationPreferences } from "@/lib/services/notification-preferences.service";
import { getAppVersion, EMBEDDED_CHANGELOG } from "@/lib/version";
import { checkForUpdates, type UpdateCheckStatus } from "@/lib/updates/update-checker";
import { detectDevicePlatform } from "@/lib/offline/device-identity";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings · Roost" },
      { name: "description", content: "Manage your profile, goals, appearance, and account." },
      { property: "og:title", content: "Settings · Roost" },
      { property: "og:description", content: "Manage your profile, goals, appearance, and account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { user, profile, refreshProfile, signOut, updatePassword } = useAuth();
  const { theme, toggle } = useTheme();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [department, setDepartment] = useState(profile?.department ?? "");
  const [semester, setSemester] = useState(profile?.semester ?? "");
  const [about, setAbout] = useState(profile?.about ?? "");
  const [skills, setSkills] = useState((profile?.skills ?? []).join(", "));
  const [interests, setInterests] = useState((profile?.interests ?? []).join(", "));
  const [daily, setDaily] = useState<number>(profile?.daily_goal_hours ?? 6);
  const [weekly, setWeekly] = useState<number>(profile?.weekly_goal_hours ?? 35);
  const [newPass, setNewPass] = useState("");
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(() => notificationPreferencesService.getPreferences());
  const [updateStatus, setUpdateStatus] = useState<UpdateCheckStatus>("idle");
  const [updateReason, setUpdateReason] = useState<string>("");
  const [releaseNotesOpen, setReleaseNotesOpen] = useState(false);

  const appVersion = getAppVersion();
  const platform = detectDevicePlatform();

  const handleCheckUpdates = async () => {
    setUpdateStatus("checking");
    setUpdateReason("");
    const res = await checkForUpdates();
    setUpdateStatus(res.status);
    if (res.reason) {
      setUpdateReason(res.reason);
    }
  };

  const updateNotifPref = (key: keyof NotificationPreferences, value: boolean) => {
    const updated = notificationPreferencesService.updatePreferences({ [key]: value });
    setNotifPrefs(updated);
    toast.success("Notification preferences saved");
  };

  const displayName = fullName || user?.email || "You";
  const initials = initialsFromName(displayName);
  const color = user ? colorForId(user.id) : "oklch(0.7 0.14 250)";

  const save = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase.from("profiles").update({
        full_name: fullName, department, semester, about,
        skills: skills.split(",").map(s => s.trim()).filter(Boolean),
        interests: interests.split(",").map(s => s.trim()).filter(Boolean),
        daily_goal_hours: daily, weekly_goal_hours: weekly,
      }).eq("id", user.id);
      if (error) throw error;
      await refreshProfile();
      toast.success("Profile updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save");
    } finally { setSaving(false); }
  };

  const onAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file || !user) return;
    setUploading(true);
    try {
      const path = `${user.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
      const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
      await supabase.from("profiles").update({ avatar_url: pub.publicUrl }).eq("id", user.id);
      await refreshProfile();
      toast.success("Avatar updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally { setUploading(false); }
  };

  const changePassword = async () => {
    if (newPass.length < 6) { toast.error("Password must be at least 6 characters"); return; }
    try {
      await updatePassword(newPass);
      setNewPass("");
      toast.success("Password updated");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };

  return (
    <div className="p-4 lg:p-6 max-w-[880px] mx-auto space-y-4">
      <div>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Account</div>
        <h1 className="text-lg font-semibold tracking-tight mt-0.5">Settings</h1>
      </div>

      <div className="hive-card p-4">
        <div className="text-[12.5px] font-medium mb-3">Profile</div>
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex items-center gap-3">
            <Avatar className="w-16 h-16 border">
              {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt={displayName} />}
              <AvatarFallback style={{ backgroundColor: color + "22", color }}>{initials}</AvatarFallback>
            </Avatar>
            <label className="cursor-pointer">
              <input type="file" accept="image/*" className="hidden" onChange={onAvatar} disabled={uploading} />
              <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border text-[12.5px] hover:bg-muted">
                <Upload className="w-3.5 h-3.5" /> {uploading ? "Uploading…" : "Change"}
              </span>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1 min-w-0">
            <Field label="Full name"><Input value={fullName} onChange={(e) => setFullName(e.target.value)} className="h-8 text-[12.5px]" /></Field>
            <Field label="Department"><Input value={department} onChange={(e) => setDepartment(e.target.value)} className="h-8 text-[12.5px]" /></Field>
            <Field label="Semester"><Input value={semester} onChange={(e) => setSemester(e.target.value)} className="h-8 text-[12.5px]" /></Field>
            <Field label="Email"><Input value={user?.email ?? ""} disabled className="h-8 text-[12.5px]" /></Field>
          </div>
        </div>
        <div className="mt-3 space-y-2.5">
          <Field label="About"><Textarea value={about} onChange={(e) => setAbout(e.target.value)} rows={3} className="text-[12.5px]" /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Field label="Skills (comma-separated)"><Input value={skills} onChange={(e) => setSkills(e.target.value)} className="h-8 text-[12.5px]" /></Field>
            <Field label="Interests (comma-separated)"><Input value={interests} onChange={(e) => setInterests(e.target.value)} className="h-8 text-[12.5px]" /></Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Daily goal (hours)"><Input type="number" min={0} step={0.5} value={daily} onChange={(e) => setDaily(Number(e.target.value))} className="h-8 text-[12.5px]" /></Field>
            <Field label="Weekly goal (hours)"><Input type="number" min={0} step={0.5} value={weekly} onChange={(e) => setWeekly(Number(e.target.value))} className="h-8 text-[12.5px]" /></Field>
          </div>
        </div>
        <div className="mt-3 flex justify-end">
          <Button size="sm" onClick={save} disabled={saving} className="h-8 gap-1.5 text-[12.5px]">
            <Save className="w-3.5 h-3.5" /> {saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="hive-card p-4">
          <div className="text-[12.5px] font-medium mb-3">Appearance</div>
          <div className="flex items-center justify-between">
            <div className="text-[12.5px] text-muted-foreground">Theme</div>
            <Button variant="outline" size="sm" onClick={toggle} className="h-8 gap-1.5 text-[12.5px]">
              {theme === "dark" ? <><Sun className="w-3.5 h-3.5" /> Light</> : <><Moon className="w-3.5 h-3.5" /> Dark</>}
            </Button>
          </div>
        </div>
        <div className="hive-card p-4">
          <div className="text-[12.5px] font-medium mb-3">Security</div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input type="password" placeholder="New password" value={newPass} onChange={(e) => setNewPass(e.target.value)} className="h-8 text-[12.5px]" />
            <Button size="sm" variant="outline" onClick={changePassword} className="h-8 text-[12.5px]">Update</Button>
          </div>
        </div>
      </div>


      <div className="hive-card p-4 space-y-4">
        <div>
          <div className="text-[13px] font-semibold">Notification Preferences</div>
          <div className="text-[11.5px] text-muted-foreground">Manage which events and channels send you notifications.</div>
        </div>

        {/* Categories */}
        <div className="space-y-2.5 pt-1">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Categories</div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between p-2.5 rounded-lg border bg-muted/20">
              <div>
                <div className="text-[12px] font-medium">Tasks</div>
                <div className="text-[10.5px] text-muted-foreground">Task assignments & due dates</div>
              </div>
              <Switch checked={notifPrefs.tasks} onCheckedChange={(v) => updateNotifPref("tasks", v)} />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg border bg-muted/20">
              <div>
                <div className="text-[12px] font-medium">Study & Goals</div>
                <div className="text-[10.5px] text-muted-foreground">Session completes & goal progress</div>
              </div>
              <Switch checked={notifPrefs.study} onCheckedChange={(v) => updateNotifPref("study", v)} />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg border bg-muted/20">
              <div>
                <div className="text-[12px] font-medium">Calendar</div>
                <div className="text-[10.5px] text-muted-foreground">Event reminders & schedule changes</div>
              </div>
              <Switch checked={notifPrefs.calendar} onCheckedChange={(v) => updateNotifPref("calendar", v)} />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg border bg-muted/20">
              <div>
                <div className="text-[12px] font-medium">Resources</div>
                <div className="text-[10.5px] text-muted-foreground">Knowledge Vault uploads</div>
              </div>
              <Switch checked={notifPrefs.resources} onCheckedChange={(v) => updateNotifPref("resources", v)} />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg border bg-muted/20">
              <div>
                <div className="text-[12px] font-medium">Team Activity</div>
                <div className="text-[10.5px] text-muted-foreground">Teammate logins & study starts</div>
              </div>
              <Switch checked={notifPrefs.team} onCheckedChange={(v) => updateNotifPref("team", v)} />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg border bg-muted/20">
              <div>
                <div className="text-[12px] font-medium">Announcements</div>
                <div className="text-[10.5px] text-muted-foreground">Workspace-wide posts</div>
              </div>
              <Switch checked={notifPrefs.announcements} onCheckedChange={(v) => updateNotifPref("announcements", v)} />
            </div>
          </div>
        </div>

        {/* Delivery Channels */}
        <div className="space-y-2.5 pt-2 border-t">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Delivery Channels</div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between p-2.5 rounded-lg border bg-muted/20">
              <div>
                <div className="text-[12px] font-medium">Android System Tray</div>
                <div className="text-[10.5px] text-muted-foreground">Native local notifications</div>
              </div>
              <Switch checked={notifPrefs.androidEnabled} onCheckedChange={(v) => updateNotifPref("androidEnabled", v)} />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg border bg-muted/20">
              <div>
                <div className="text-[12px] font-medium">Sound</div>
                <div className="text-[10.5px] text-muted-foreground">Play notification alert sound</div>
              </div>
              <Switch checked={notifPrefs.sound} onCheckedChange={(v) => updateNotifPref("sound", v)} />
            </div>
          </div>
        </div>
      </div>

      {/* Storage & Sync System */}
      <div className="hive-card p-4 space-y-3">
        <div>
          <div className="text-[12.5px] font-medium flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-primary" />
            <span>Storage & Sync</span>
          </div>
          <div className="text-[11.5px] text-muted-foreground mt-0.5">
            Manage offline mutation queue, network synchronization health, and run diagnostic recovery.
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="p-3 rounded-lg border bg-muted/20 flex flex-col justify-between gap-2.5">
            <div className="space-y-1">
              <div className="text-[12px] font-medium flex items-center gap-1.5">
                <RotateCw className="w-3.5 h-3.5 text-primary" />
                <span>Sync Center</span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Inspect offline mutation queue and trigger manual synchronization.
              </div>
            </div>
            <Link to="/sync-center">
              <Button variant="outline" size="sm" className="h-7 w-full gap-1.5 text-[11.5px]">
                <span>Open Sync Center</span>
                <ExternalLink className="w-3 h-3 text-muted-foreground" />
              </Button>
            </Link>
          </div>

          <div className="p-3 rounded-lg border bg-muted/20 flex flex-col justify-between gap-2.5">
            <div className="space-y-1">
              <div className="text-[12px] font-medium flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                <span>Sync Diagnostics</span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Examine dead-letter queues, conflict metrics, and execute recovery actions.
              </div>
            </div>
            <Link to="/sync-diagnostics">
              <Button variant="outline" size="sm" className="h-7 w-full gap-1.5 text-[11.5px]">
                <span>Open Diagnostics</span>
                <ExternalLink className="w-3 h-3 text-muted-foreground" />
              </Button>
            </Link>
          </div>
        </div>
      </div>
      {/* About & Updates System */}
      <div className="hive-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[12.5px] font-medium flex items-center gap-2">
              <Info className="w-4 h-4 text-primary" />
              <span>About & Updates</span>
            </div>
            <div className="text-[11.5px] text-muted-foreground mt-0.5">
              Installed version, build environment, release notes, and update status.
            </div>
          </div>
          <Badge variant="outline" className="text-[11px] font-mono uppercase tracking-wider">
            {platform}
          </Badge>
        </div>

        <div className="p-3 rounded-lg border bg-muted/20 space-y-3">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="text-[11px] text-muted-foreground uppercase font-medium tracking-wide">
                Installed Version
              </div>
              <div className="text-[14px] font-semibold text-foreground flex items-center gap-2">
                <span>v{appVersion}</span>
                <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-normal">
                  Production Build
                </Badge>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Dialog open={releaseNotesOpen} onOpenChange={setReleaseNotesOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm" className="h-7 gap-1.5 text-[11.5px]">
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    <span>Release Notes</span>
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle className="text-base flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-primary" />
                      <span>Release Notes & Changelog</span>
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                      Verified historical milestones and changes for Roost.
                    </DialogDescription>
                  </DialogHeader>

                  <div className="space-y-4 py-2">
                    {EMBEDDED_CHANGELOG.map((note) => (
                      <div key={note.version} className="p-3 rounded-lg border bg-muted/20 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-semibold text-foreground">
                            v{note.version} — {note.title}
                          </span>
                          {note.version === appVersion && (
                            <Badge variant="default" className="text-[9.5px] h-4 px-1.5">
                              Current
                            </Badge>
                          )}
                        </div>
                        <ul className="text-[11.5px] text-muted-foreground space-y-1 list-disc pl-4">
                          {note.highlights.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </DialogContent>
              </Dialog>

              <Button
                variant="outline"
                size="sm"
                onClick={handleCheckUpdates}
                disabled={updateStatus === "checking"}
                className="h-7 gap-1.5 text-[11.5px]"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-muted-foreground ${updateStatus === "checking" ? "animate-spin text-primary" : ""}`} />
                <span>{updateStatus === "checking" ? "Checking..." : "Check for Updates"}</span>
              </Button>
            </div>
          </div>

          {/* Update Status Banner / Feedback */}
          {updateStatus !== "idle" && (
            <div className="pt-2 border-t text-[11.5px] flex items-center gap-2">
              {updateStatus === "checking" && (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                  <span className="text-muted-foreground">Checking remote manifest...</span>
                </>
              )}
              {updateStatus === "up-to-date" && (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="text-foreground font-medium">Installed version is up to date.</span>
                </>
              )}
              {updateStatus === "update-available" && (
                <>
                  <AlertCircle className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="text-foreground font-medium">{updateReason || "A newer version is available."}</span>
                </>
              )}
              {updateStatus === "offline" && (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="text-muted-foreground">Device is offline. Using installed version.</span>
                </>
              )}
              {updateStatus === "unavailable" && (
                <>
                  <HelpCircle className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <span className="text-muted-foreground">
                    Update check unavailable: {updateReason || "No remote source configured."}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="hive-card p-4 flex items-center justify-between">
        <div>
          <div className="text-[12.5px] font-medium">Sign out</div>
          <div className="text-[11.5px] text-muted-foreground">End your session on this device.</div>
        </div>
        <Button variant="outline" size="sm" onClick={async () => { await signOut(); toast.success("Signed out"); }} className="h-8 gap-1.5 text-[12.5px]">
          <LogOut className="w-3.5 h-3.5" /> Sign out
        </Button>
      </div>

      <div className="text-center pt-2 pb-4">
        <span className="text-[11px] font-medium text-muted-foreground/75">
          Roost v{appVersion} · Production Build
        </span>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
