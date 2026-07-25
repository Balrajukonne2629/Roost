import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { supabase } from "@/integrations/supabase/client";
import { colorForId, initialsFromName, useAuth } from "@/lib/auth";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function ProfileDialog({ open, onOpenChange }: Props) {
  const { user, profile, refreshProfile } = useAuth();
  const [form, setForm] = useState({
    full_name: "",
    department: "",
    semester: "",
    about: "",
    skills: "",
    interests: "",
    daily_goal_hours: 6,
    weekly_goal_hours: 35,
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (profile && open) {
      setForm({
        full_name: profile.full_name,
        department: profile.department,
        semester: profile.semester,
        about: profile.about,
        skills: profile.skills.join(", "),
        interests: profile.interests.join(", "),
        daily_goal_hours: Number(profile.daily_goal_hours),
        weekly_goal_hours: Number(profile.weekly_goal_hours),
      });
    }
  }, [profile, open]);

  const save = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase.from("profiles").update({
        full_name: form.full_name.trim(),
        department: form.department.trim(),
        semester: form.semester.trim(),
        about: form.about.trim(),
        skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
        interests: form.interests.split(",").map((s) => s.trim()).filter(Boolean),
        daily_goal_hours: Number(form.daily_goal_hours) || 0,
        weekly_goal_hours: Number(form.weekly_goal_hours) || 0,
      }).eq("id", user.id);
      if (error) throw error;
      await refreshProfile();
      toast.success("Profile updated");
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (file: File) => {
    if (!user) return;
    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const path = `${user.id}/avatar-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;
      // Private bucket → generate long-lived signed URL for display
      const { data: signed, error: sErr } = await supabase.storage.from("avatars").createSignedUrl(path, 60 * 60 * 24 * 365);
      if (sErr) throw sErr;
      const { error: pErr } = await supabase.from("profiles").update({ avatar_url: signed.signedUrl }).eq("id", user.id);
      if (pErr) throw pErr;
      await refreshProfile();
      toast.success("Photo updated");
    } catch (e: any) {
      toast.error(e?.message ?? "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  if (!user || !profile) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[14px]">Edit profile</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="relative">
              <Avatar className="w-14 h-14">
                {profile.avatar_url && <AvatarImage src={profile.avatar_url} alt={profile.full_name} />}
                <AvatarFallback style={{ backgroundColor: colorForId(user.id) + "22", color: colorForId(user.id) }} className="text-[13px] font-medium">
                  {initialsFromName(profile.full_name || "?")}
                </AvatarFallback>
              </Avatar>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-primary text-primary-foreground grid place-items-center border-2 border-background"
                disabled={uploading}
                title="Change photo"
              >
                {uploading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Camera className="w-3 h-3" />}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadAvatar(f);
                  e.target.value = "";
                }}
              />
            </div>
            <div className="text-[12px] text-muted-foreground">
              JPG, PNG, or WebP. Max ~5 MB.
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Full name"><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="h-9 text-[13px]" /></Field>
            <Field label="Department"><Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="h-9 text-[13px]" placeholder="CSE" /></Field>
            <Field label="Semester"><Input value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} className="h-9 text-[13px]" placeholder="6th Sem" /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Daily (h)"><Input type="number" step="0.5" value={form.daily_goal_hours} onChange={(e) => setForm({ ...form, daily_goal_hours: +e.target.value })} className="h-9 text-[13px]" /></Field>
              <Field label="Weekly (h)"><Input type="number" step="1" value={form.weekly_goal_hours} onChange={(e) => setForm({ ...form, weekly_goal_hours: +e.target.value })} className="h-9 text-[13px]" /></Field>
            </div>
          </div>

          <Field label="About"><Textarea value={form.about} onChange={(e) => setForm({ ...form, about: e.target.value })} className="text-[13px] min-h-[64px]" placeholder="A short bio" /></Field>
          <Field label="Skills"><Input value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} className="h-9 text-[13px]" placeholder="DSA, Python, ML" /></Field>
          <Field label="Interests"><Input value={form.interests} onChange={(e) => setForm({ ...form, interests: e.target.value })} className="h-9 text-[13px]" placeholder="GATE, Hackathons" /></Field>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button size="sm" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[11.5px] text-muted-foreground font-normal">{label}</Label>
      {children}
    </div>
  );
}
