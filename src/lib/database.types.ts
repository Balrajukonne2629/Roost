import type { WeekDay } from "./recurrence";

export type ActiveSession = Database["public"]["Functions"]["start_session"]["Returns"];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          department: string;
          semester: string;
          about: string;
          avatar_url: string | null;
          avatar_path: string | null;
          timezone: string;
          daily_study_goal_hours: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string;
          department?: string;
          semester?: string;
          about?: string;
          avatar_url?: string | null;
          avatar_path?: string | null;
          timezone?: string;
          daily_study_goal_hours?: number;
        };
        Update: {
          full_name?: string;
          department?: string;
          semester?: string;
          about?: string;
          avatar_url?: string | null;
          avatar_path?: string | null;
          timezone?: string;
          daily_study_goal_hours?: number;
        };
        Relationships: [];
      };
      teams: {
        Row: {
          id: string;
          slug: string;
          name: string;
          join_code: string;
          created_by: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          slug: string;
          name: string;
          join_code: string;
          created_by: string;
        };
        Update: {
          name?: string;
          join_code?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      team_members: {
        Row: {
          team_id: string;
          user_id: string;
          role: "member" | "admin";
          joined_at: string;
        };
        Insert: {
          team_id: string;
          user_id: string;
          role?: "member" | "admin";
        };
        Update: {
          role?: "member" | "admin";
        };
        Relationships: [{
          foreignKeyName: "team_members_team_id_fkey";
          columns: ["team_id"];
          isOneToOne: false;
          referencedRelation: "teams";
          referencedColumns: ["id"];
        }];
      };
      join_requests: {
        Row: {
          id: string;
          team_id: string;
          user_id: string;
          status: "pending" | "approved" | "denied" | "cancelled";
          created_at: string;
          reviewed_by: string | null;
          reviewed_at: string | null;
        };
        Insert: {
          team_id: string;
          user_id: string;
          status?: "pending" | "approved" | "denied" | "cancelled";
        };
        Update: {
          status?: "pending" | "approved" | "denied" | "cancelled";
        };
        Relationships: [];
      };
      invites: {
        Row: {
          id: string;
          team_id: string;
          email: string;
          invited_by: string;
          status: "pending" | "accepted" | "declined" | "expired";
          expires_at: string;
          created_at: string;
        };
        Insert: {
          team_id: string;
          email: string;
          invited_by: string;
        };
        Update: {
          status?: "pending" | "accepted" | "declined" | "expired";
        };
        Relationships: [];
      };
      activities: {
        Row: {
          id: string;
          team_id: string;
          user_id: string;
          name: string;
          normalized_key: string;
          color: string | null;
          created_at: string;
        };
        Insert: {
          team_id: string;
          user_id: string;
          name: string;
          normalized_key: string;
          color?: string | null;
        };
        Update: {
          name?: string;
          normalized_key?: string;
          color?: string | null;
        };
        Relationships: [];
      };
      study_sessions: {
        Row: {
          id: string;
          user_id: string;
          team_id: string;
          activity_id: string | null;
          subject: string;
          started_at: string;
          ended_at: string;
          focus_seconds: number;
          break_seconds: number;
          break_count: number;
          notes: string | null;
          edited_at: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          user_id: string;
          team_id: string;
          activity_id?: string | null;
          subject: string;
          started_at: string;
          ended_at: string;
          focus_seconds: number;
          break_seconds?: number;
          break_count?: number;
          notes?: string | null;
        };
        Update: {
          activity_id?: string | null;
          subject?: string;
          started_at?: string;
          ended_at?: string;
          focus_seconds?: number;
          break_seconds?: number;
          break_count?: number;
          notes?: string | null;
          edited_at?: string | null;
        };
        Relationships: [];
      };
      session_events: {
        Row: {
          id: string;
          session_id: string;
          user_id: string;
          team_id: string;
          event_type: "start" | "break" | "resume" | "stop";
          subject: string;
          activity_id: string | null;
          occurred_at: string;
          seq: number;
        };
        Insert: {
          session_id: string;
          user_id: string;
          team_id: string;
          event_type: "start" | "break" | "resume" | "stop";
          subject: string;
          activity_id?: string | null;
          occurred_at?: string;
          seq: number;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      live_status: {
        Row: {
          user_id: string;
          team_id: string;
          state: "studying" | "break" | "paused" | "idle";
          activity_id: string | null;
          activity_name: string | null;
          state_since: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          team_id: string;
          state: "studying" | "break" | "paused" | "idle";
          activity_id?: string | null;
          activity_name?: string | null;
          state_since?: string;
          updated_at?: string;
        };
        Update: {
          state?: "studying" | "break" | "paused" | "idle";
          activity_id?: string | null;
          activity_name?: string | null;
          state_since?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      goals: {
        Row: {
          id: string;
          user_id: string;
          team_id: string;
          kind: "weekly_hours" | "monthly_hours" | "activity_hours";
          activity_id: string | null;
          target_hours: number;
          starts_on: string;
          ends_on: string;
          archived_at: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          team_id: string;
          kind: "weekly_hours" | "monthly_hours" | "activity_hours";
          activity_id?: string | null;
          target_hours: number;
          starts_on: string;
          ends_on: string;
        };
        Update: {
          target_hours?: number;
          starts_on?: string;
          ends_on?: string;
          archived_at?: string | null;
        };
        Relationships: [];
      };
      team_goals: {
        Row: {
          id: string;
          team_id: string;
          weekly_target_hours: number;
          updated_by: string;
          updated_at: string;
        };
        Insert: {
          team_id: string;
          weekly_target_hours: number;
          updated_by: string;
        };
        Update: {
          weekly_target_hours?: number;
          updated_by?: string;
        };
        Relationships: [];
      };
      projects: {
        Row: {
          id: string;
          team_id: string;
          name: string;
          description: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          team_id: string;
          name: string;
          description?: string;
          created_by: string;
        };
        Update: {
          name?: string;
          description?: string;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          id: string;
          team_id: string;
          project_id: string | null;
          parent_id: string | null;
          creator_id: string;
          scope: "personal" | "team";
          title: string;
          notes: string;
          priority: "low" | "medium" | "high";
          status: "todo" | "in_progress" | "done";
          progress: number;
          due_date: string | null;
          position: number;
          subtasks: Array<{ id: string; title: string; done: boolean }>;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          team_id: string;
          project_id?: string | null;
          parent_id?: string | null;
          creator_id: string;
          scope?: "personal" | "team";
          title: string;
          notes?: string;
          priority?: "low" | "medium" | "high";
          status?: "todo" | "in_progress" | "done";
          progress?: number;
          due_date?: string | null;
          position?: number;
          subtasks?: Array<{ id: string; title: string; done: boolean }>;
        };
        Update: {
          project_id?: string | null;
          parent_id?: string | null;
          title?: string;
          notes?: string;
          priority?: "low" | "medium" | "high";
          status?: "todo" | "in_progress" | "done";
          progress?: number;
          due_date?: string | null;
          position?: number;
          subtasks?: Array<{ id: string; title: string; done: boolean }>;
        };
        Relationships: [];
      };
      task_assignees: {
        Row: {
          task_id: string;
          user_id: string;
        };
        Insert: {
          task_id: string;
          user_id: string;
        };
        Update: {
          task_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      task_comments: {
        Row: {
          id: string;
          task_id: string;
          team_id: string;
          user_id: string;
          body: string;
          created_at: string;
        };
        Insert: {
          task_id: string;
          team_id: string;
          user_id: string;
          body: string;
        };
        Update: {
          body?: string;
        };
        Relationships: [];
      };
      calendar_events: {
        Row: {
          id: string;
          team_id: string;
          creator_id: string;
          visibility: "personal" | "team";
          title: string;
          description: string | null;
          event_type: string;
          location: string | null;
          color: string;
          reminder_minutes: number | null;
          starts_at: string;
          ends_at: string | null;
          recurrence_rule: "daily" | "weekdays" | "weekly" | "monthly" | "yearly" | null;
          recurrence_interval: number | null;
          recurrence_days: WeekDay[] | null;
          recurrence_end_date: string | null;
          recurrence_count: number | null;
          recurrence_exceptions: string[] | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          team_id: string;
          creator_id: string;
          visibility?: "personal" | "team";
          title: string;
          description?: string | null;
          event_type?: string;
          location?: string | null;
          color?: string;
          reminder_minutes?: number | null;
          starts_at: string;
          ends_at?: string | null;
          recurrence_rule?: "daily" | "weekdays" | "weekly" | "monthly" | "yearly" | null;
          recurrence_interval?: number | null;
          recurrence_days?: WeekDay[] | null;
          recurrence_end_date?: string | null;
          recurrence_count?: number | null;
          recurrence_exceptions?: string[] | null;
        };
        Update: {
          title?: string;
          description?: string | null;
          event_type?: string;
          location?: string | null;
          color?: string;
          reminder_minutes?: number | null;
          starts_at?: string;
          ends_at?: string | null;
          recurrence_exceptions?: string[] | null;
        };
        Relationships: [];
      };
      chat_messages: {
        Row: {
          id: string;
          team_id: string;
          user_id: string;
          body: string;
          reply_to_id: string | null;
          is_pinned: boolean;
          edited_at: string | null;
          created_at: string;
        };
        Insert: {
          team_id: string;
          user_id: string;
          body: string;
          reply_to_id?: string | null;
        };
        Update: {
          body?: string;
          is_pinned?: boolean;
          edited_at?: string | null;
        };
        Relationships: [];
      };
      announcements: {
        Row: {
          id: string;
          team_id: string;
          author_id: string;
          title: string;
          body: string;
          is_pinned: boolean;
          due_date: string | null;
          created_at: string;
        };
        Insert: {
          team_id: string;
          author_id: string;
          title: string;
          body: string;
          due_date?: string | null;
        };
        Update: {
          title?: string;
          body?: string;
          is_pinned?: boolean;
        };
        Relationships: [];
      };
      vault_items: {
        Row: {
          id: string;
          team_id: string;
          uploader_id: string;
          kind: "note" | "file" | "link";
          title: string;
          url: string | null;
          storage_path: string | null;
          folder: string;
          tags: string[];
          is_pinned: boolean;
          is_favorite: boolean;
          created_at: string;
        };
        Insert: {
          team_id: string;
          uploader_id: string;
          kind: "note" | "file" | "link";
          title: string;
          url?: string | null;
          storage_path?: string | null;
          folder?: string;
          tags?: string[];
        };
        Update: {
          title?: string;
          is_pinned?: boolean;
          is_favorite?: boolean;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          team_id: string | null;
          type: string;
          title: string;
          body: string;
          target_path: string;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          team_id?: string | null;
          type: string;
          title: string;
          body?: string;
          target_path?: string;
        };
        Update: {
          read_at?: string | null;
        };
        Relationships: [];
      };
      notification_preferences: {
        Row: {
          user_id: string;
          type: string;
          enabled: boolean;
        };
        Insert: {
          user_id: string;
          type: string;
          enabled: boolean;
        };
        Update: {
          enabled?: boolean;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      get_active_session: {
        Args: Record<string, never>;
        Returns: ActiveSession | null;
      };
      heartbeat_session: {
        Args: { p_session_id: string };
        Returns: ActiveSession | null;
      };
      take_break: {
        Args: { p_session_id: string; p_expected_seq: number };
        Returns: ActiveSession | null;
      };
      resume_session: {
        Args: { p_session_id: string; p_expected_seq: number };
        Returns: ActiveSession | null;
      };
      stop_session: {
        Args: { p_session_id: string } & (
          | { p_expected_seq?: number; p_offline_at?: never }
          | { p_offline_at: string; p_expected_seq?: never }
        );
        Returns: string;
      };
      start_session: {
        Args: {
          p_team_id: string;
          p_subject: string;
          p_activity_id?: string | null;
          p_session_id?: string;
        };
        Returns: {
          user_id: string;
          team_id: string;
          session_id: string;
          subject: string;
          activity_id: string | null;
          started_at: string;
          state: "studying" | "break";
          state_since: string;
          breaks: string;
          break_count: number;
          seq: number;
        };
      };
      create_team: {
        Args: { p_name: string; p_slug: string };
        Returns: Database["public"]["Tables"]["teams"]["Row"];
      };
      request_to_join_team: {
        Args: { p_identifier: string };
        Returns: Database["public"]["Tables"]["join_requests"]["Row"];
      };
      review_join_request: {
        Args: { p_request_id: string; p_approve: boolean };
        Returns: Database["public"]["Tables"]["join_requests"]["Row"];
      };
      get_pending_join_requests: {
        Args: { p_team_id: string };
        Returns: Array<{
          id: string;
          user_id: string;
          display_name: string;
          avatar_path: string | null;
          created_at: string;
        }>;
      };
      accept_invite: {
        Args: { p_invite_id: string };
        Returns: Database["public"]["Tables"]["invites"]["Row"];
      };
      reset_join_code: {
        Args: { p_team_id: string };
        Returns: string;
      };
      set_member_role: {
        Args: { p_team_id: string; p_user_id: string; p_role: "member" | "admin" };
        Returns: undefined;
      };
      remove_team_member: {
        Args: { p_team_id: string; p_user_id: string };
        Returns: undefined;
      };
      leave_team: {
        Args: Record<string, never> | { p_team_id: string };
        Returns: undefined;
      };
      soft_delete_team: {
        Args: { p_team_id: string; p_confirm_name: string };
        Returns: undefined;
      };
      get_team_analytics_summary: {
        Args: { p_team_id: string; p_tz?: string };
        Returns: {
          today_seconds: number;
          week_seconds: number;
          month_seconds: number;
          team_streak: number;
          top_subjects: Array<{ subject: string; total_sec: number }>;
          members: Array<{ user_id: string; full_name: string; week_sec: number }>;
          heatmap: Array<{ day: string; total_sec: number }>;
        };
      };
      get_team_activity_feed: {
        Args: { p_team_id: string; p_limit?: number };
        Returns: Array<{
          id: string;
          kind: string;
          actor_id: string;
          actor_name: string;
          summary: string;
          occurred_at: string;
        }>;
      };
      search_team_items: {
        Args: { p_team_id: string; p_query: string };
        Returns: Array<{
          entity_type: string;
          entity_id: string;
          title: string;
          subtitle: string;
          target_path: string;
          rank: number;
        }>;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
