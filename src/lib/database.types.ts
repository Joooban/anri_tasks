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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      admin_approval_requests: {
        Row: {
          created_at: string
          id: string
          requested_admin_role_id: string | null
          requested_by: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          target_profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          requested_admin_role_id?: string | null
          requested_by: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          target_profile_id: string
        }
        Update: {
          created_at?: string
          id?: string
          requested_admin_role_id?: string | null
          requested_by?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          target_profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_approval_requests_requested_admin_role_id_fkey"
            columns: ["requested_admin_role_id"]
            isOneToOne: false
            referencedRelation: "admin_roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_approval_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_approval_requests_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_approval_requests_target_profile_id_fkey"
            columns: ["target_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_role_permissions: {
        Row: {
          permission: string
          role_id: string
        }
        ComputedFields: never
        Insert: {
          permission: string
          role_id: string
        }
        Update: {
          permission?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "admin_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_roles: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          id: string
          name: string
          requires_approval: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          name: string
          requires_approval?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          name?: string
          requires_approval?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_roles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      allowed_emails: {
        Row: {
          added_by: string | null
          created_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          email: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          email?: string
        }
        Relationships: [
          {
            foreignKeyName: "allowed_emails_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          author_id: string
          body: string
          created_at: string
          department_id: string | null
          expires_at: string | null
          id: string
          pinned: boolean
          publish_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          department_id?: string | null
          expires_at?: string | null
          id?: string
          pinned?: boolean
          publish_at?: string
          title: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          department_id?: string | null
          expires_at?: string | null
          id?: string
          pinned?: boolean
          publish_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: Json | null
          id: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          task_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      boss_dashboard_prefs: {
        Row: {
          enabled_widgets: string[]
          profile_id: string
          widget_order: string[]
        }
        ComputedFields: never
        Insert: {
          enabled_widgets?: string[]
          profile_id: string
          widget_order?: string[]
        }
        Update: {
          enabled_widgets?: string[]
          profile_id?: string
          widget_order?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "boss_dashboard_prefs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          all_day: boolean
          created_at: string
          created_by: string
          department_id: string | null
          description: string | null
          end_at: string | null
          id: string
          meeting_link: string | null
          start_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean
          created_at?: string
          created_by: string
          department_id?: string | null
          description?: string | null
          end_at?: string | null
          id?: string
          meeting_link?: string | null
          start_at: string
          title: string
        }
        Update: {
          all_day?: boolean
          created_at?: string
          created_by?: string
          department_id?: string | null
          description?: string | null
          end_at?: string | null
          id?: string
          meeting_link?: string | null
          start_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          joined_at: string
          last_read_at: string | null
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          joined_at?: string
          last_read_at?: string | null
          profile_id: string
        }
        Update: {
          conversation_id?: string
          joined_at?: string
          last_read_at?: string | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_group: boolean
          last_message_at: string
          name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          is_group?: boolean
          last_message_at?: string
          name?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_group?: boolean
          last_message_at?: string
          name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          created_at: string
          has_account: boolean
          id: string
          name: string
          parent_id: string | null
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          has_account?: boolean
          id?: string
          name: string
          parent_id?: string | null
          slug: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          has_account?: boolean
          id?: string
          name?: string
          parent_id?: string | null
          slug?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "departments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      document_templates: {
        Row: {
          created_at: string
          department_id: string | null
          file_name: string
          id: string
          process_group: string | null
          reference_code: string | null
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department_id?: string | null
          file_name: string
          id?: string
          process_group?: string | null
          reference_code?: string | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          department_id?: string | null
          file_name?: string
          id?: string
          process_group?: string | null
          reference_code?: string | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_templates_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_templates_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      drafting_usage: {
        Row: {
          profile_id: string
          usage_date: string
          use_count: number
        }
        ComputedFields: never
        Insert: {
          profile_id: string
          usage_date?: string
          use_count?: number
        }
        Update: {
          profile_id?: string
          usage_date?: string
          use_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "drafting_usage_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          announcement_id: string | null
          created_at: string
          id: string
          read_at: string | null
          recipient_id: string
          task_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          announcement_id?: string | null
          created_at?: string
          id?: string
          read_at?: string | null
          recipient_id: string
          task_id?: string | null
          type: string
        }
        Update: {
          actor_id?: string | null
          announcement_id?: string | null
          created_at?: string
          id?: string
          read_at?: string | null
          recipient_id?: string
          task_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_files: {
        Row: {
          created_at: string
          file_name: string
          file_size: number | null
          id: string
          mime_type: string | null
          owner_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          owner_id: string
          storage_path: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          owner_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_files_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          admin_role_id: string | null
          avatar_url: string | null
          birthday_day: number | null
          birthday_month: number | null
          created_at: string
          deactivated_at: string | null
          department_id: string | null
          email: string
          full_name: string | null
          id: string
          nickname: string | null
          role: string
        }
        ComputedFields: never
        Insert: {
          admin_role_id?: string | null
          avatar_url?: string | null
          birthday_day?: number | null
          birthday_month?: number | null
          created_at?: string
          deactivated_at?: string | null
          department_id?: string | null
          email: string
          full_name?: string | null
          id: string
          nickname?: string | null
          role?: string
        }
        Update: {
          admin_role_id?: string | null
          avatar_url?: string | null
          birthday_day?: number | null
          birthday_month?: number | null
          created_at?: string
          deactivated_at?: string | null
          department_id?: string | null
          email?: string
          full_name?: string | null
          id?: string
          nickname?: string | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_admin_role_id_fkey"
            columns: ["admin_role_id"]
            isOneToOne: false
            referencedRelation: "admin_roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_task_schedules: {
        Row: {
          active: boolean
          created_at: string
          created_by: string
          frequency: string
          id: string
          interval_count: number
          last_created_at: string | null
          next_run_on: string
          template_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by: string
          frequency: string
          id?: string
          interval_count?: number
          last_created_at?: string | null
          next_run_on: string
          template_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string
          frequency?: string
          id?: string
          interval_count?: number
          last_created_at?: string | null
          next_run_on?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_task_schedules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_task_schedules_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "task_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      system_settings: {
        Row: {
          id: boolean
          maintenance: boolean
          maintenance_message: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          maintenance?: boolean
          maintenance_message?: string | null
          updated_at?: string
        }
        Update: {
          id?: boolean
          maintenance?: boolean
          maintenance_message?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      task_assignees: {
        Row: {
          assignee_type: string
          completed_at: string | null
          completed_by: string | null
          department_id: string | null
          id: string
          notes: string | null
          profile_id: string | null
          requires_confirmation: boolean
          started_at: string | null
          status: string
          step_order: number
          task_id: string
        }
        ComputedFields: never
        Insert: {
          assignee_type: string
          completed_at?: string | null
          completed_by?: string | null
          department_id?: string | null
          id?: string
          notes?: string | null
          profile_id?: string | null
          requires_confirmation?: boolean
          started_at?: string | null
          status?: string
          step_order: number
          task_id: string
        }
        Update: {
          assignee_type?: string
          completed_at?: string | null
          completed_by?: string | null
          department_id?: string | null
          id?: string
          notes?: string | null
          profile_id?: string | null
          requires_confirmation?: boolean
          started_at?: string | null
          status?: string
          step_order?: number
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_assignees_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignees_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignees_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignees_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_size: number | null
          id: string
          mime_type: string | null
          storage_path: string
          task_id: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          storage_path: string
          task_id: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_name?: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          storage_path?: string
          task_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_attachments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          task_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_reference_counters: {
        Row: {
          next_seq: number
          year: number
        }
        ComputedFields: never
        Insert: {
          next_seq?: number
          year: number
        }
        Update: {
          next_seq?: number
          year?: number
        }
        Relationships: []
      }
      task_templates: {
        Row: {
          chain: NonNullable<Json>
          created_at: string
          created_by: string
          description: string | null
          id: string
          is_personal: boolean
          name: string
          task_type_id: string | null
          title: string | null
          visibility: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          chain?: NonNullable<Json>
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          is_personal?: boolean
          name: string
          task_type_id?: string | null
          title?: string | null
          visibility?: NonNullable<Json>
        }
        Update: {
          chain?: NonNullable<Json>
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          is_personal?: boolean
          name?: string
          task_type_id?: string | null
          title?: string | null
          visibility?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "task_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_templates_task_type_id_fkey"
            columns: ["task_type_id"]
            isOneToOne: false
            referencedRelation: "task_types"
            referencedColumns: ["id"]
          },
        ]
      }
      task_types: {
        Row: {
          color: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          id?: string
          name: string
        }
        Update: {
          color?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      task_visibility: {
        Row: {
          department_id: string | null
          id: string
          profile_id: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          department_id?: string | null
          id?: string
          profile_id?: string | null
          task_id: string
        }
        Update: {
          department_id?: string | null
          id?: string
          profile_id?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_visibility_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_visibility_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_visibility_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          created_at: string
          created_by: string
          creator_department_id: string | null
          deadline: string | null
          description: string | null
          id: string
          is_personal: boolean
          reference_number: string | null
          status: string
          task_type_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          creator_department_id?: string | null
          deadline?: string | null
          description?: string | null
          id?: string
          is_personal?: boolean
          reference_number?: string | null
          status?: string
          task_type_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          creator_department_id?: string | null
          deadline?: string | null
          description?: string | null
          id?: string
          is_personal?: boolean
          reference_number?: string | null
          status?: string
          task_type_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_creator_department_id_fkey"
            columns: ["creator_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_task_type_id_fkey"
            columns: ["task_type_id"]
            isOneToOne: false
            referencedRelation: "task_types"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      task_departments: {
        Row: {
          department_id: string | null
          task_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      add_allowed_email_rpc: { Args: { p_email: string }; Returns: undefined }
      add_comment_mentions_rpc: {
        Args: { p_mentioned_ids: string[]; p_task_id: string }
        Returns: undefined
      }
      add_task_comment_rpc: {
        Args: { p_body: string; p_task_id: string }
        Returns: string
      }
      approve_admin_role_request_rpc: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      assign_admin_role_rpc: {
        Args: { p_admin_role_id: string; p_profile_id: string }
        Returns: Json
      }
      block_step_rpc: {
        Args: { p_assignee_id: string; p_notes: string }
        Returns: undefined
      }
      can_act_on_step: {
        Args: { p_department_id: string; p_profile_id: string }
        Returns: boolean
      }
      can_view_task: { Args: { p_task_id: string }; Returns: boolean }
      cancel_task_rpc: { Args: { p_task_id: string }; Returns: undefined }
      check_and_use_draft_quota_rpc: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      complete_step_rpc: { Args: { p_assignee_id: string }; Returns: undefined }
      confirm_step_rpc: { Args: { p_assignee_id: string }; Returns: undefined }
      create_admin_role_rpc: {
        Args: {
          p_description: string
          p_name: string
          p_permissions: string[]
          p_requires_approval: boolean
        }
        Returns: string
      }
      create_announcement_rpc: {
        Args: {
          p_body: string
          p_company_wide: boolean
          p_expires_at: string
          p_pinned: boolean
          p_publish_at: string
          p_title: string
        }
        Returns: string
      }
      create_conversation_rpc: {
        Args: {
          p_is_group: boolean
          p_name: string
          p_participant_ids: string[]
        }
        Returns: string
      }
      create_deadline_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      create_meeting_rpc: {
        Args: {
          p_company_wide: boolean
          p_description: string
          p_end_at: string
          p_meeting_link: string
          p_start_at: string
          p_title: string
        }
        Returns: string
      }
      create_recurring_schedule_rpc: {
        Args: {
          p_frequency: string
          p_interval: number
          p_start_on: string
          p_template_id: string
        }
        Returns: string
      }
      create_task_from_template: {
        Args: { p_creator: string; p_template_id: string }
        Returns: string
      }
      create_task_rpc: {
        Args: {
          p_chain: Json
          p_deadline: string
          p_description: string
          p_is_personal: boolean
          p_task_type_id: string
          p_title: string
          p_visibility: Json
        }
        Returns: string
      }
      create_task_template_rpc: {
        Args: {
          p_chain: Json
          p_description: string
          p_is_personal: boolean
          p_name: string
          p_task_type_id: string
          p_title: string
          p_visibility: Json
        }
        Returns: string
      }
      delete_admin_role_rpc: { Args: { p_role_id: string }; Returns: undefined }
      delete_announcement_rpc: { Args: { p_id: string }; Returns: undefined }
      delete_cancelled_task_rpc: {
        Args: { p_task_id: string }
        Returns: undefined
      }
      delete_recurring_schedule_rpc: {
        Args: { p_id: string }
        Returns: undefined
      }
      delete_task_template_rpc: { Args: { p_id: string }; Returns: undefined }
      finish_unconfirmable_step_rpc: {
        Args: { p_assignee_id: string }
        Returns: undefined
      }
      get_my_permissions_rpc: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      get_task_mentionables: {
        Args: { p_task_id: string }
        Returns: {
          id: string
          name: string
        }[]
      }
      get_unread_message_count_rpc: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      has_permission: { Args: { p_permission: string }; Returns: boolean }
      is_active_member: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_any_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_assignee: {
        Args: { p_department_id: string; p_profile_id: string }
        Returns: boolean
      }
      is_boss_or_supervisor: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_conversation_participant: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      is_email_allowed: { Args: { p_email: string }; Returns: boolean }
      list_allowed_emails_rpc: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
        }[]
      }
      log_audit: {
        Args: {
          p_action: string
          p_actor_id: string
          p_details?: Json
          p_task_id: string
        }
        Returns: undefined
      }
      maintenance_gate: { Args: Record<PropertyKey, never>; Returns: Json }
      mark_all_notifications_read: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      mark_conversation_read_rpc: {
        Args: { p_conversation_id: string }
        Returns: undefined
      }
      mark_notifications_read: { Args: { p_ids: string[] }; Returns: undefined }
      my_department_id: { Args: Record<PropertyKey, never>; Returns: string }
      my_role: { Args: Record<PropertyKey, never>; Returns: string }
      next_task_reference_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      notify_assignee: {
        Args: {
          p_actor: string
          p_assignee_type: string
          p_department: string
          p_profile: string
          p_task: string
          p_type: string
        }
        Returns: undefined
      }
      notify_one: {
        Args: {
          p_actor: string
          p_announcement: string
          p_recipient: string
          p_task: string
          p_type: string
        }
        Returns: undefined
      }
      notify_participants: {
        Args: { p_actor: string; p_task: string; p_type: string }
        Returns: undefined
      }
      reactivate_user_rpc: {
        Args: { p_profile_id: string }
        Returns: undefined
      }
      reject_admin_role_request_rpc: {
        Args: { p_reason: string; p_request_id: string }
        Returns: undefined
      }
      remove_allowed_email_rpc: {
        Args: { p_email: string }
        Returns: undefined
      }
      remove_user_rpc: { Args: { p_profile_id: string }; Returns: undefined }
      run_due_recurring_tasks: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      send_message_rpc: {
        Args: { p_body: string; p_conversation_id: string }
        Returns: string
      }
      set_recurring_schedule_active_rpc: {
        Args: { p_active: boolean; p_id: string }
        Returns: undefined
      }
      task_participant_ids: {
        Args: { p_task_id: string }
        Returns: {
          id: string
        }[]
      }
      unblock_step_rpc: { Args: { p_assignee_id: string }; Returns: undefined }
      update_account_rpc: {
        Args: {
          p_birthday_day: number
          p_birthday_month: number
          p_department_id: string
          p_profile_id: string
          p_role: string
        }
        Returns: undefined
      }
      update_admin_role_rpc: {
        Args: {
          p_description: string
          p_name: string
          p_permissions: string[]
          p_requires_approval: boolean
          p_role_id: string
        }
        Returns: undefined
      }
      update_announcement_rpc: {
        Args: {
          p_body: string
          p_expires_at: string
          p_id: string
          p_pinned: boolean
          p_publish_at: string
          p_title: string
        }
        Returns: undefined
      }
      update_my_nickname_rpc: {
        Args: { p_nickname: string }
        Returns: undefined
      }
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
