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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          code: string
          company_id: string
          id: string
          is_active: boolean
          is_postable: boolean
          name_ar: string
          name_en: string
          parent_id: string | null
          type: Database["public"]["Enums"]["account_type"]
        }
        ComputedFields: never
        Insert: {
          code: string
          company_id: string
          id?: string
          is_active?: boolean
          is_postable?: boolean
          name_ar: string
          name_en: string
          parent_id?: string | null
          type: Database["public"]["Enums"]["account_type"]
        }
        Update: {
          code?: string
          company_id?: string
          id?: string
          is_active?: boolean
          is_postable?: boolean
          name_ar?: string
          name_en?: string
          parent_id?: string | null
          type?: Database["public"]["Enums"]["account_type"]
        }
        Relationships: [
          {
            foreignKeyName: "accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor: string | null
          at: string
          company_id: string | null
          id: number
          new_data: Json | null
          old_data: Json | null
          row_id: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          company_id?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          company_id?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      bank_reconciliations: {
        Row: {
          book_balance: number
          cash_account_id: string
          company_id: string
          completed_at: string | null
          completed_by: string | null
          id: string
          is_completed: boolean
          statement_balance: number
          statement_date: string
        }
        ComputedFields: never
        Insert: {
          book_balance: number
          cash_account_id: string
          company_id: string
          completed_at?: string | null
          completed_by?: string | null
          id?: string
          is_completed?: boolean
          statement_balance: number
          statement_date: string
        }
        Update: {
          book_balance?: number
          cash_account_id?: string
          company_id?: string
          completed_at?: string | null
          completed_by?: string | null
          id?: string
          is_completed?: boolean
          statement_balance?: number
          statement_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_reconciliations_cash_account_id_fkey"
            columns: ["cash_account_id"]
            isOneToOne: false
            referencedRelation: "cash_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_reconciliations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_statement_lines: {
        Row: {
          amount: number
          cash_account_id: string
          company_id: string
          description: string
          id: string
          matched_line_id: string | null
          reconciliation_id: string | null
          reference: string | null
          txn_date: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cash_account_id: string
          company_id: string
          description?: string
          id?: string
          matched_line_id?: string | null
          reconciliation_id?: string | null
          reference?: string | null
          txn_date: string
        }
        Update: {
          amount?: number
          cash_account_id?: string
          company_id?: string
          description?: string
          id?: string
          matched_line_id?: string | null
          reconciliation_id?: string | null
          reference?: string | null
          txn_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_statement_lines_cash_account_id_fkey"
            columns: ["cash_account_id"]
            isOneToOne: false
            referencedRelation: "cash_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_statement_lines_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_statement_lines_matched_line_id_fkey"
            columns: ["matched_line_id"]
            isOneToOne: false
            referencedRelation: "journal_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_statement_lines_reconciliation_id_fkey"
            columns: ["reconciliation_id"]
            isOneToOne: false
            referencedRelation: "bank_reconciliations"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          code: string
          company_id: string
          id: string
          name_ar: string
          name_en: string
        }
        ComputedFields: never
        Insert: {
          code: string
          company_id: string
          id?: string
          name_ar: string
          name_en: string
        }
        Update: {
          code?: string
          company_id?: string
          id?: string
          name_ar?: string
          name_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_accounts: {
        Row: {
          bank_name: string | null
          branch_id: string | null
          company_id: string
          currency: string
          gl_account_id: string
          iban: string | null
          id: string
          is_active: boolean
          kind: Database["public"]["Enums"]["cash_account_kind"]
          name_ar: string
          name_en: string
        }
        ComputedFields: never
        Insert: {
          bank_name?: string | null
          branch_id?: string | null
          company_id: string
          currency?: string
          gl_account_id: string
          iban?: string | null
          id?: string
          is_active?: boolean
          kind: Database["public"]["Enums"]["cash_account_kind"]
          name_ar: string
          name_en: string
        }
        Update: {
          bank_name?: string | null
          branch_id?: string | null
          company_id?: string
          currency?: string
          gl_account_id?: string
          iban?: string | null
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["cash_account_kind"]
          name_ar?: string
          name_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_accounts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_accounts_gl_account_id_fkey"
            columns: ["gl_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          base_currency: string
          code: string
          group_id: string
          id: string
          name_ar: string
          name_en: string
        }
        ComputedFields: never
        Insert: {
          base_currency?: string
          code: string
          group_id: string
          id?: string
          name_ar: string
          name_en: string
        }
        Update: {
          base_currency?: string
          code?: string
          group_id?: string
          id?: string
          name_ar?: string
          name_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "companies_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_periods: {
        Row: {
          company_id: string
          end_date: string
          id: string
          is_closed: boolean
          name: string
          start_date: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          end_date: string
          id?: string
          is_closed?: boolean
          name: string
          start_date: string
        }
        Update: {
          company_id?: string
          end_date?: string
          id?: string
          is_closed?: boolean
          name?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_periods_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          code: string
          id: string
          name_ar: string
          name_en: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          id?: string
          name_ar: string
          name_en: string
          tenant_id: string
        }
        Update: {
          code?: string
          id?: string
          name_ar?: string
          name_en?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "groups_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entries: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string
          currency: string
          entry_date: string
          entry_no: number
          id: string
          memo: string
          posted_at: string | null
          reverses_id: string | null
          status: Database["public"]["Enums"]["entry_status"]
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string
          currency?: string
          entry_date: string
          entry_no?: never
          id?: string
          memo?: string
          posted_at?: string | null
          reverses_id?: string | null
          status?: Database["public"]["Enums"]["entry_status"]
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string
          currency?: string
          entry_date?: string
          entry_no?: never
          id?: string
          memo?: string
          posted_at?: string | null
          reverses_id?: string | null
          status?: Database["public"]["Enums"]["entry_status"]
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_lines: {
        Row: {
          account_id: string
          cost_center: string | null
          credit: number
          debit: number
          description: string
          entry_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          cost_center?: string | null
          credit?: number
          debit?: number
          description?: string
          entry_id: string
          id?: string
        }
        Update: {
          account_id?: string
          cost_center?: string | null
          credit?: number
          debit?: number
          description?: string
          entry_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_lines_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          code: string
          created_at: string
          id: string
          name_ar: string
          name_en: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          name_ar: string
          name_en: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          name_ar?: string
          name_en?: string
        }
        Relationships: []
      }
      user_company_scopes: {
        Row: {
          company_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          user_id: string
        }
        Update: {
          company_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_company_scopes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      bmk_create_journal: {
        Args: {
          b: string
          c: string
          entry_day: string
          lines: Json
          memo: string
          period: string
          request_id: string
          t: string
        }
        Returns: string
      }
      bmk_create_reversal: {
        Args: {
          b: string
          c: string
          entry_day: string
          original_id: string
          period: string
          reason: string
          request_id: string
          t: string
        }
        Returns: string
      }
      bmk_general_ledger: {
        Args: { b: string; c: string; period: string; t: string }
        Returns: {
          account_code: string
          account_id: string
          account_name: string
          credit: number
          debit: number
          description: string
          entry_date: string
          journal_id: string
          line_no: number
        }[]
      }
      bmk_journal_workspace: {
        Args: {
          after_date?: string
          after_id?: string
          b: string
          c: string
          page_size?: number
          period?: string
          t: string
        }
        Returns: Json
      }
      bmk_session: { Args: Record<PropertyKey, never>; Returns: Json }
      bmk_transition_journal: {
        Args: {
          b: string
          c: string
          entry_id: string
          operation: string
          t: string
        }
        Returns: string
      }
      bmk_trial_balance: {
        Args: { b: string; c: string; period: string; t: string }
        Returns: {
          account_code: string
          account_id: string
          account_name: string
          net_movement: number
          total_credit: number
          total_debit: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      user_company_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
    }
    Enums: {
      account_type: "asset" | "liability" | "equity" | "revenue" | "expense"
      app_role:
        | "system_admin"
        | "group_admin"
        | "company_admin"
        | "accountant"
        | "viewer"
      cash_account_kind: "cash_box" | "bank"
      entry_status: "draft" | "posted" | "reversed"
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
    Enums: {
      account_type: ["asset", "liability", "equity", "revenue", "expense"],
      app_role: [
        "system_admin",
        "group_admin",
        "company_admin",
        "accountant",
        "viewer",
      ],
      cash_account_kind: ["cash_box", "bank"],
      entry_status: ["draft", "posted", "reversed"],
    },
  },
} as const
