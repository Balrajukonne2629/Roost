import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export interface Exam {
  id: string;
  created_by: string;
  name: string;
  subject: string;
  description: string;
  exam_date: string;
}

export function useExams() {
  const { user } = useAuth();
  const [exams, setExams] = useState<Exam[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!user) { setExams([]); setReady(false); return; }
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("exams").select("*").order("exam_date");
      if (!cancelled && data) { setExams(data as unknown as Exam[]); setReady(true); }
    })();
    const ch = supabase
      .channel("exams-ch")
      .on("postgres_changes", { event: "*", schema: "public", table: "exams" }, (payload) => {
        setExams((prev) => {
          if (payload.eventType === "DELETE") return prev.filter((e) => e.id !== (payload.old as Exam).id);
          const row = payload.new as Exam;
          const idx = prev.findIndex((e) => e.id === row.id);
          const next = idx === -1 ? [...prev, row] : prev.slice();
          if (idx !== -1) next[idx] = row;
          return next.sort((a, b) => a.exam_date.localeCompare(b.exam_date));
        });
      })
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, [user]);

  const upcoming = exams
    .filter((e) => new Date(e.exam_date).getTime() > Date.now())
    .sort((a, b) => a.exam_date.localeCompare(b.exam_date));

  return { exams, upcoming, next: upcoming[0] ?? null, ready };
}

export async function createExam(input: { name: string; subject: string; description: string; exam_date: string; created_by: string }) {
  const { error } = await supabase.from("exams").insert(input);
  if (error) throw error;
}

export async function deleteExam(id: string) {
  const { error } = await supabase.from("exams").delete().eq("id", id);
  if (error) throw error;
}
