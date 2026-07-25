import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createExam } from "@/lib/exams";
import { useAuth } from "@/lib/auth";

export function ExamDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [when, setWhen] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await createExam({
        name: name.trim(),
        subject: subject.trim(),
        description: description.trim(),
        exam_date: new Date(when).toISOString(),
        created_by: user.id,
      });
      toast.success("Exam added");
      onOpenChange(false);
      setName(""); setSubject(""); setDescription(""); setWhen("");
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to add exam");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[14px]">Add exam</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <Field label="Name"><Input required value={name} onChange={(e) => setName(e.target.value)} className="h-9 text-[13px]" placeholder="DBMS Mid-Sem" /></Field>
          <Field label="Subject"><Input value={subject} onChange={(e) => setSubject(e.target.value)} className="h-9 text-[13px]" placeholder="DBMS" /></Field>
          <Field label="Date & time"><Input required type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="h-9 text-[13px]" /></Field>
          <Field label="Description (optional)"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} className="text-[13px] min-h-[64px]" /></Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" size="sm" disabled={saving || !name.trim() || !when}>{saving ? "Adding…" : "Add exam"}</Button>
          </div>
        </form>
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
