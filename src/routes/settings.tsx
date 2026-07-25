import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Moon, Sun, LogOut, Save, Upload, Bell, BellOff } from "lucide-react";
import { toast } from "sonner";
import { colorForId, initialsFromName } from "@/lib/auth";
import { useMentionNotifications } from "@/lib/notifications";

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
  const mentions = useMentionNotifications();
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

      <div className="hive-card p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium">Mention notifications</div>
            <div className="text-[11.5px] text-muted-foreground mt-0.5">
              Get a desktop notification when someone <span className="font-mono">@mentions</span> you and Hive isn't focused.
              {mentions.permission === "unsupported" && " Your browser doesn't support notifications."}
              {mentions.permission === "denied" && " You blocked notifications for this site — re-enable them in your browser's site settings."}
              {mentions.permission === "default" && " Requires one-time browser permission."}
              {mentions.permission === "granted" && !mentions.enabled && " Permission granted — turn on to start receiving alerts."}
              {mentions.permission === "granted" && mentions.enabled && " Enabled on this device. Alerts fire while your browser is running, even when Hive isn't the active tab."}
            </div>
          </div>
          {mentions.permission === "granted" && mentions.enabled ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => { mentions.disable(); toast.success("Mention alerts disabled on this device"); }}
              className="h-8 gap-1.5 text-[12.5px] shrink-0"
            >
              <BellOff className="w-3.5 h-3.5" /> Disable
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={mentions.permission === "unsupported" || mentions.permission === "denied"}
              onClick={async () => {
                const result = await mentions.enable();
                if (result === "granted") toast.success("Mention alerts enabled on this device");
                else if (result === "denied") toast.error("Permission denied — enable notifications in browser settings");
              }}
              className="h-8 gap-1.5 text-[12.5px] shrink-0"
            >
              <Bell className="w-3.5 h-3.5" /> Enable
            </Button>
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
