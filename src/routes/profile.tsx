import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MemberAvatar } from "@/components/member-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { detectBrowserTimezone, useProfile, type ProfileRow } from "@/hooks/use-profile";
import { clearSignedUrlCache, getSignedAvatarUrls } from "@/hooks/use-team-profiles";
import { resizeAvatarToWebp, resolveMemberDisplay } from "@/lib/avatar";
import { getSupabase } from "@/lib/supabase";

export const Route = createFileRoute("/profile")({
  component: ProfilePage,
});

function ProfilePage() {
  const { user, signOut } = useAuth();
  const { profile, isLoading, updateProfile, isUpdating } = useProfile(user?.id);

  if (!user) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">Sign in to view and edit your profile.</p>
        <Button asChild className="mt-3">
          <Link to="/auth">Go to sign in</Link>
        </Button>
      </div>
    );
  }

  if (isLoading || !profile) {
    return (
      <div className="mx-auto max-w-lg space-y-3">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <ProfileForm
      key={profile.updated_at}
      profile={profile}
      isUpdating={isUpdating}
      onSave={async (patch) => {
        await updateProfile(patch);
        toast.success("Profile saved");
      }}
      onSignOut={async () => {
        await signOut();
        toast.success("Signed out");
      }}
    />
  );
}

function ProfileForm({
  profile,
  isUpdating,
  onSave,
  onSignOut,
}: {
  profile: ProfileRow;
  isUpdating: boolean;
  onSave: (patch: Partial<ProfileRow>) => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const qc = useQueryClient();
  const [fullName, setFullName] = useState(profile.full_name);
  const [department, setDepartment] = useState(profile.department);
  const [semester, setSemester] = useState(profile.semester);
  const [about, setAbout] = useState(profile.about);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url ?? "");
  const [signedAvatarUrl, setSignedAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [timezone, setTimezone] = useState(profile.timezone || detectBrowserTimezone());
  const [goalHours, setGoalHours] = useState(String(profile.daily_study_goal_hours));

  useEffect(() => {
    if (!profile.avatar_path) {
      setSignedAvatarUrl(null);
      return;
    }
    let cancelled = false;
    void getSignedAvatarUrls([profile.avatar_path]).then((m) => {
      if (!cancelled) setSignedAvatarUrl(m.get(profile.avatar_path!) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [profile.avatar_path]);

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const webp = await resizeAvatarToWebp(file);
      const path = `${profile.id}/avatar.webp`;
      const { error } = await getSupabase()
        .storage.from("avatars")
        .upload(path, webp, { contentType: "image/webp", upsert: true });
      if (error) throw error;
      clearSignedUrlCache();
      await onSave({ avatar_path: path });
      const urls = await getSignedAvatarUrls([path]);
      setSignedAvatarUrl(urls.get(path) ?? null);
      await qc.invalidateQueries({ queryKey: ["team-profiles"] });
      toast.success("Avatar uploaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload avatar");
    } finally {
      setUploadingAvatar(false);
      e.target.value = "";
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const hours = Number(goalHours);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
      toast.error("Daily study goal must be between 0.5 and 24 hours");
      return;
    }
    try {
      await onSave({
        full_name: fullName.trim(),
        department: department.trim(),
        semester: semester.trim(),
        about: about.trim(),
        avatar_url: avatarUrl.trim() || null,
        timezone: timezone.trim() || "UTC",
        daily_study_goal_hours: hours,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save profile");
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto max-w-lg space-y-4 rounded-xl border border-border bg-card p-5"
    >
      <h1 className="page-heading">Profile</h1>
      <div className="space-y-1.5">
        <Label htmlFor="p-name">Full name</Label>
        <Input id="p-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="p-dept">Department</Label>
          <Input id="p-dept" value={department} onChange={(e) => setDepartment(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-sem">Semester</Label>
          <Input id="p-sem" value={semester} onChange={(e) => setSemester(e.target.value)} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-about">About</Label>
        <Textarea id="p-about" value={about} onChange={(e) => setAbout(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="p-avatar-file">Avatar</Label>
        <div className="flex items-center gap-3">
          <MemberAvatar
            size="md"
            member={resolveMemberDisplay(profile, signedAvatarUrl)}
          />
          <Input
            id="p-avatar-file"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={uploadingAvatar}
            onChange={(e) => void handleAvatarUpload(e)}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-avatar">Avatar URL (fallback)</Label>
        <Input id="p-avatar" value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-tz">Timezone (IANA)</Label>
        <div className="flex gap-2">
          <Input id="p-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          <Button type="button" variant="outline" onClick={() => setTimezone(detectBrowserTimezone())}>
            Detect
          </Button>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-goal">Daily study goal (hours)</Label>
        <Input
          id="p-goal"
          type="number"
          step="0.5"
          min="0.5"
          max="24"
          value={goalHours}
          onChange={(e) => setGoalHours(e.target.value)}
        />
      </div>
      <div className="flex items-center justify-between pt-2">
        <Button type="button" variant="outline" onClick={onSignOut}>
          Sign out
        </Button>
        <Button type="submit" disabled={isUpdating}>
          Save profile
        </Button>
      </div>
    </form>
  );
}
