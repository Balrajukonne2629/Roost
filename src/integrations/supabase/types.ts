export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      projects: {
        Row: {
          created_at: string
          created_by: string
          due_date: string | null
          id: string
          members: string[]
          notes: string | null
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          due_date?: string | null
          id?: string
          members?: string[]
          notes?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          due_date?: string | null
          id?: string
          members?: string[]
          notes?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      announcements: {
        Row: {
          attachments: Json
          body: string | null
          created_at: string
          created_by: string
          due_date: string | null
          id: string
          pinned: boolean
          title: string
          updated_at: string
        }
        Insert: {
          attachments?: Json
          body?: string | null
          created_at?: string
          created_by: string
          due_date?: string | null
          id?: string
          pinned?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          attachments?: Json
          body?: string | null
          created_at?: string
          created_by?: string
          due_date?: string | null
          id?: string
          pinned?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      calendar_events: {
        Row: {
          attachments: Json
          color: string
          created_at: string
          creator_id: string
          description: string | null
          ends_at: string | null
          event_type: string
          id: string
          location: string | null
          reminder_minutes: number | null
          starts_at: string
          subject: string | null
          title: string
          updated_at: string
          visibility: string
        }
        Insert: {
          attachments?: Json
          color?: string
          created_at?: string
          creator_id: string
          description?: string | null
          ends_at?: string | null
          event_type?: string
          id?: string
          location?: string | null
          reminder_minutes?: number | null
          starts_at: string
          subject?: string | null
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          attachments?: Json
          color?: string
          created_at?: string
          creator_id?: string
          description?: string | null
          ends_at?: string | null
          event_type?: string
          id?: string
          location?: string | null
          reminder_minutes?: number | null
          starts_at?: string
          subject?: string | null
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          attachments: Json
          content: string
          created_at: string
          edited_at: string | null
          id: string
          mentions: string[]
          pinned: boolean
          reply_to: string | null
          sender_id: string
        }
        Insert: {
          attachments?: Json
          content?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          mentions?: string[]
          pinned?: boolean
          reply_to?: string | null
          sender_id: string
        }
        Update: {
          attachments?: Json
          content?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          mentions?: string[]
          pinned?: boolean
          reply_to?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_reply_to_fkey"
            columns: ["reply_to"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_reads: {
        Row: {
          last_read_at: string
          updated_at: string
          user_id: string
        }
        Insert: {
          last_read_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          last_read_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      exams: {
        Row: {
          created_at: string
          created_by: string
          description: string
          exam_date: string
          id: string
          name: string
          subject: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          description?: string
          exam_date: string
          id?: string
          name: string
          subject?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string
          exam_date?: string
          id?: string
          name?: string
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      live_sessions: {
        Row: {
          accumulated_break_seconds: number
          break_start: string | null
          checkpoint_fired: boolean
          checkpoint_seconds: number
          notes: string | null
          session_start: string | null
          state_version: number
          status: string
          streak: number
          subject: string
          today_hours: number
          updated_at: string
          user_id: string
        }
        Insert: {
          accumulated_break_seconds?: number
          break_start?: string | null
          checkpoint_fired?: boolean
          checkpoint_seconds?: number
          notes?: string | null
          session_start?: string | null
          state_version?: number
          status?: string
          streak?: number
          subject?: string
          today_hours?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          accumulated_break_seconds?: number
          break_start?: string | null
          checkpoint_fired?: boolean
          checkpoint_seconds?: number
          notes?: string | null
          session_start?: string | null
          state_version?: number
          status?: string
          streak?: number
          subject?: string
          today_hours?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          description: string
          entity_id: string | null
          entity_type: string | null
          id: string
          metadata: Json
          read: boolean
          title: string
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          metadata?: Json
          read?: boolean
          title: string
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          metadata?: Json
          read?: boolean
          title?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          about: string
          avatar_url: string | null
          created_at: string
          daily_goal_hours: number
          department: string
          full_name: string
          id: string
          interests: string[]
          semester: string
          skills: string[]
          timezone: string | null
          updated_at: string
          weekly_goal_hours: number
        }
        Insert: {
          about?: string
          avatar_url?: string | null
          created_at?: string
          daily_goal_hours?: number
          department?: string
          full_name?: string
          id: string
          interests?: string[]
          semester?: string
          skills?: string[]
          timezone?: string | null
          updated_at?: string
          weekly_goal_hours?: number
        }
        Update: {
          about?: string
          avatar_url?: string | null
          created_at?: string
          daily_goal_hours?: number
          department?: string
          full_name?: string
          id?: string
          interests?: string[]
          semester?: string
          skills?: string[]
          timezone?: string | null
          updated_at?: string
          weekly_goal_hours?: number
        }
        Relationships: []
      }
      study_activities: {
        Row: {
          id: string
          user_id: string
          name: string
          last_used_at: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          last_used_at?: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          last_used_at?: string
          created_at?: string
        }
        Relationships: []
      }
      study_goals: {
        Row: {
          id: string
          user_id: string
          goal_type: string
          name: string
          target_hours: number
          activity_name: string | null
          activity_id: string | null
          starts_at: string
          ends_at: string | null
          status: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          goal_type: string
          name: string
          target_hours: number
          activity_name?: string | null
          activity_id?: string | null
          starts_at?: string
          ends_at?: string | null
          status?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          goal_type?: string
          name?: string
          target_hours?: number
          activity_name?: string | null
          activity_id?: string | null
          starts_at?: string
          ends_at?: string | null
          status?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_goals_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "study_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      study_sessions: {
        Row: {
          activity_id: string | null
          break_seconds: number
          checkpoint_seconds: number | null
          created_at: string
          edited_at?: string | null
          ended_at: string | null
          focus_seconds: number
          id: string
          notes: string | null
          pause_count: number | null
          session_outcome: string | null
          started_at: string
          subject: string
          user_id: string
        }
        Insert: {
          activity_id?: string | null
          break_seconds?: number
          checkpoint_seconds?: number | null
          created_at?: string
          edited_at?: string | null
          ended_at?: string | null
          focus_seconds?: number
          id?: string
          notes?: string | null
          pause_count?: number | null
          session_outcome?: string | null
          started_at: string
          subject: string
          user_id: string
        }
        Update: {
          activity_id?: string | null
          break_seconds?: number
          checkpoint_seconds?: number | null
          created_at?: string
          edited_at?: string | null
          ended_at?: string | null
          focus_seconds?: number
          id?: string
          notes?: string | null
          pause_count?: number | null
          session_outcome?: string | null
          started_at?: string
          subject?: string
          user_id?: string
        }
        Relationships: []
      }
      todos: {
        Row: {
          activity_id: string | null
          assignees: string[]
          attachments: Json
          comments: Json
          completed_at: string | null
          created_at: string
          creator_id: string
          due_date: string | null
          id: string
          notes: string | null
          position: number
          priority: string
          progress: number
          scope: string
          status: string
          subtasks: Json
          title: string
          updated_at: string
        }
        Insert: {
          activity_id?: string | null
          assignees?: string[]
          attachments?: Json
          comments?: Json
          completed_at?: string | null
          created_at?: string
          creator_id: string
          due_date?: string | null
          id?: string
          notes?: string | null
          position?: number
          priority?: string
          progress?: number
          scope: string
          status?: string
          subtasks?: Json
          title: string
          updated_at?: string
        }
        Update: {
          activity_id?: string | null
          assignees?: string[]
          attachments?: Json
          comments?: Json
          completed_at?: string | null
          created_at?: string
          creator_id?: string
          due_date?: string | null
          id?: string
          notes?: string | null
          position?: number
          priority?: string
          progress?: number
          scope?: string
          status?: string
          subtasks?: Json
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "todos_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "study_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_items: {
        Row: {
          created_at: string
          created_by: string
          favorite: boolean
          folder: string
          id: string
          kind: string
          mime: string | null
          pinned: boolean
          size_bytes: number
          storage_path: string | null
          tags: string[]
          title: string
          updated_at: string
          url: string | null
        }
        Insert: {
          created_at?: string
          created_by: string
          favorite?: boolean
          folder?: string
          id?: string
          kind?: string
          mime?: string | null
          pinned?: boolean
          size_bytes?: number
          storage_path?: string | null
          tags?: string[]
          title: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          favorite?: boolean
          folder?: string
          id?: string
          kind?: string
          mime?: string | null
          pinned?: boolean
          size_bytes?: number
          storage_path?: string | null
          tags?: string[]
          title?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      toggle_chat_pin: { Args: { _message_id: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
