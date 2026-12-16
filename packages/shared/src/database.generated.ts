export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      bid_statuses: {
        Row: {
          id: number;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          type: string;
        };
        Update: {
          id?: never;
          type?: string;
        };
        Relationships: [];
      };
      bids: {
        Row: {
          company: string;
          created_at: string;
          datetime: string;
          id: string;
          job_description: string | null;
          job_id: string | null;
          job_url: string | null;
          profile_id: string;
          resume_id: string;
          role: string;
          status_id: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company: string;
          created_at?: string;
          datetime?: string;
          id?: string;
          job_description?: string | null;
          job_id?: string | null;
          job_url?: string | null;
          profile_id: string;
          resume_id: string;
          role: string;
          status_id: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          company?: string;
          created_at?: string;
          datetime?: string;
          id?: string;
          job_description?: string | null;
          job_id?: string | null;
          job_url?: string | null;
          profile_id?: string;
          resume_id?: string;
          role?: string;
          status_id?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bids_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bids_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bids_resume_id_fkey";
            columns: ["resume_id"];
            isOneToOne: true;
            referencedRelation: "resumes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bids_status_id_fkey";
            columns: ["status_id"];
            isOneToOne: false;
            referencedRelation: "bid_statuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bids_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      blacklist_companies: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      jobs: {
        Row: {
          company: string;
          created_at: string;
          employ_type: string | null;
          id: string;
          job_description: string | null;
          location: string | null;
          post_datetime: string | null;
          role: string;
          updated_at: string;
          url: string;
          work_type: string | null;
        };
        ComputedFields: never;
        Insert: {
          company: string;
          created_at?: string;
          employ_type?: string | null;
          id?: string;
          job_description?: string | null;
          location?: string | null;
          post_datetime?: string | null;
          role: string;
          updated_at?: string;
          url: string;
          work_type?: string | null;
        };
        Update: {
          company?: string;
          created_at?: string;
          employ_type?: string | null;
          id?: string;
          job_description?: string | null;
          location?: string | null;
          post_datetime?: string | null;
          role?: string;
          updated_at?: string;
          url?: string;
          work_type?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          address: string | null;
          certification: NonNullable<Json>;
          created_at: string;
          education: NonNullable<Json>;
          email_address: string | null;
          experience: NonNullable<Json>;
          id: string;
          main_skills: string[];
          name: string;
          phone_number: string | null;
          linkedin_url: string | null;
          github_url: string | null;
          website_url: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          certification?: NonNullable<Json>;
          created_at?: string;
          education?: NonNullable<Json>;
          email_address?: string | null;
          experience?: NonNullable<Json>;
          id?: string;
          main_skills?: string[];
          name: string;
          phone_number?: string | null;
          linkedin_url?: string | null;
          github_url?: string | null;
          website_url?: string | null;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          certification?: NonNullable<Json>;
          created_at?: string;
          education?: NonNullable<Json>;
          email_address?: string | null;
          experience?: NonNullable<Json>;
          id?: string;
          main_skills?: string[];
          name?: string;
          phone_number?: string | null;
          linkedin_url?: string | null;
          github_url?: string | null;
          website_url?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      resumes: {
        Row: {
          content: NonNullable<Json>;
          created_at: string;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          content: NonNullable<Json>;
          created_at?: string;
          id?: string;
          updated_at?: string;
        };
        Update: {
          content?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      roles: {
        Row: {
          id: number;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          name: string;
        };
        Update: {
          id?: never;
          name?: string;
        };
        Relationships: [];
      };
      user_profiles: {
        Row: {
          created_at: string;
          profile_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          profile_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          profile_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_profiles_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_profiles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      users: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          name: string;
          role_id: number;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          id: string;
          name: string;
          role_id: number;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          name?: string;
          role_id?: number;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "users_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      bid_owner_names: {
        Args: { bid_ids: string[] };
        Returns: {
          bid_id: string;
          owner_name: string;
        }[];
      };
      create_bid: {
        Args: {
          for_user_id?: string;
          job_id: string;
          profile_id: string;
          resume_content: Json;
        };
        Returns: {
          company: string;
          created_at: string;
          datetime: string;
          id: string;
          job_description: string | null;
          job_id: string | null;
          job_url: string | null;
          profile_id: string;
          resume_id: string;
          role: string;
          status_id: number;
          updated_at: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "bids";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_bid_details: {
        Args: {
          bid_datetime?: string;
          bid_status_id?: number;
          for_user_id?: string;
          job_id: string;
          profile_id: string;
          resume_content: Json;
        };
        Returns: {
          company: string;
          created_at: string;
          datetime: string;
          id: string;
          job_description: string | null;
          job_id: string | null;
          job_url: string | null;
          profile_id: string;
          resume_id: string;
          role: string;
          status_id: number;
          updated_at: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "bids";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      bid_company_history: {
        Args: { target_company: string; target_profile: string };
        Returns: {
          id: string;
          datetime: string;
          role: string;
          status_type: string;
          job_url: string | null;
        }[];
      };
      create_manual_bid: {
        Args: {
          bid_status_id?: number;
          company: string;
          job_description?: string;
          job_url?: string;
          profile_id: string;
          resume_content: Json;
          role: string;
        };
        Returns: {
          company: string;
          created_at: string;
          datetime: string;
          id: string;
          job_description: string | null;
          job_id: string | null;
          job_url: string | null;
          profile_id: string;
          resume_id: string;
          role: string;
          status_id: number;
          updated_at: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "bids";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_manual_bid_with_history: {
        Args: {
          allow_duplicate: boolean;
          bid_status_id?: number;
          company: string;
          job_description?: string;
          job_url?: string;
          profile_id: string;
          resume_content: Json;
          role: string;
        };
        Returns: {
          company: string;
          created_at: string;
          datetime: string;
          id: string;
          job_description: string | null;
          job_id: string | null;
          job_url: string | null;
          profile_id: string;
          resume_id: string;
          role: string;
          status_id: number;
          updated_at: string;
          user_id: string;
        };
        SetofOptions: {
          from: "*";
          to: "bids";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_profile: {
        Args: { profile_data: Json };
        Returns: {
          address: string | null;
          certification: NonNullable<Json>;
          created_at: string;
          education: NonNullable<Json>;
          email_address: string | null;
          experience: NonNullable<Json>;
          id: string;
          main_skills: string[];
          name: string;
          phone_number: string | null;
          linkedin_url: string | null;
          github_url: string | null;
          website_url: string | null;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "profiles";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      current_account: {
        Args: Record<PropertyKey, never>;
        Returns: {
          email: string;
          id: string;
          name: string;
          role: string;
          status: string;
        }[];
      };
      delete_profile: { Args: { profile_id: string }; Returns: undefined };
      is_company_blacklisted: {
        Args: { company_name: string };
        Returns: boolean;
      };
      reserve_first_admin: { Args: { email: string }; Returns: string };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
