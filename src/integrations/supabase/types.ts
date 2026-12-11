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
      bmk_add_platform_admin: {
        Args: { p_auth_user_id: string; p_display_name: string }
        Returns: string
      }
      bmk_ap_workspace: {
        Args: { b: string; c: string; t: string }
        Returns: Json
      }
      bmk_ar_workspace: {
        Args: { b: string; c: string; t: string }
        Returns: Json
      }
      bmk_balances_by_dimension: {
        Args: {
          c: string
          p_dim: string
          p_from: string
          p_to: string
          t: string
        }
        Returns: Json
      }
      bmk_budget_vs_actual: {
        Args: {
          c: string
          p_budget_id: string
          p_from: string
          p_to: string
          t: string
        }
        Returns: Json
      }
      bmk_budget_workspace: {
        Args: { c: string; p_fiscal_year_id: string; t: string }
        Returns: Json
      }
      bmk_calc_tax: {
        Args: { c: string; p_base: number; p_code: string; t: string }
        Returns: number
      }
      bmk_chart_workspace: { Args: { c: string; t: string }; Returns: Json }
      bmk_check_splitting: {
        Args: { c: string; p_je: string; t: string }
        Returns: Json
      }
      bmk_claim_invite: { Args: Record<PropertyKey, never>; Returns: number }
      bmk_claim_platform_admin: {
        Args: { p_display_name: string }
        Returns: string
      }
      bmk_clear_items: {
        Args: { c: string; p_item_ids: string[]; t: string }
        Returns: string
      }
      bmk_close_fiscal_year: {
        Args: {
          c: string
          p_fiscal_year_id: string
          p_next_fiscal_year_id: string
          p_retained_earnings_account_id: string
          t: string
        }
        Returns: Json
      }
      bmk_company_settings_get: {
        Args: { c: string; t: string }
        Returns: Json
      }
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
      bmk_create_stock_movement: {
        Args: {
          b: string
          c: string
          p_date: string
          p_item_id: string
          p_number: string
          p_offset_account_id: string
          p_quantity: number
          p_reference: string
          p_type: string
          p_unit_cost: number
          p_warehouse_id: string
          t: string
        }
        Returns: string
      }
      bmk_enter_opening_balances: {
        Args: {
          c: string
          p_as_of: string
          p_fiscal_year_id: string
          p_lines: Json
          t: string
        }
        Returns: string
      }
      bmk_financial_statements: {
        Args: { c: string; p_from: string; p_to: string; t: string }
        Returns: Json
      }
      bmk_fx_revalue: {
        Args: {
          b: string
          c: string
          p_as_of: string
          p_foreign_amount: number
          p_gain_account: string
          p_loss_account: string
          p_monetary_account: string
          p_new_rate: number
          p_old_rate: number
          t: string
        }
        Returns: Json
      }
      bmk_fx_workspace: { Args: { c: string; t: string }; Returns: Json }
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
      bmk_group_add_trial_modules: {
        Args: { p_modules: string[]; t: string }
        Returns: undefined
      }
      bmk_group_consolidated_tb: {
        Args: { p_from: string; p_group_id: string; p_to: string; t: string }
        Returns: Json
      }
      bmk_group_create_company: {
        Args: {
          p_branch_code: string
          p_branch_name: string
          p_code: string
          p_currency: string
          p_group_id: string
          p_name: string
          t: string
        }
        Returns: string
      }
      bmk_group_overview: { Args: { t: string }; Returns: Json }
      bmk_inventory_workspace: {
        Args: { b: string; c: string; t: string }
        Returns: Json
      }
      bmk_invite_admin: {
        Args: {
          p_company_id: string
          p_email: string
          p_role: string
          t: string
        }
        Returns: string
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
      bmk_ledgers_workspace: { Args: { c: string; t: string }; Returns: Json }
      bmk_masterdata_workspace: {
        Args: { b: string; c: string; t: string }
        Returns: Json
      }
      bmk_module_catalog: { Args: { t: string }; Returns: Json }
      bmk_my_entitlements: { Args: { c: string; t: string }; Returns: Json }
      bmk_numbering_workspace: { Args: { c: string; t: string }; Returns: Json }
      bmk_open_items_workspace: {
        Args: {
          c: string
          p_account_id: string
          p_only_open: boolean
          t: string
        }
        Returns: Json
      }
      bmk_partners_workspace: {
        Args: { b: string; c: string; t: string }
        Returns: Json
      }
      bmk_platform_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      bmk_post_ap_invoice: {
        Args: { b: string; c: string; p_invoice_id: string; t: string }
        Returns: string
      }
      bmk_post_ap_payment: {
        Args: { b: string; c: string; p_id: string; t: string }
        Returns: string
      }
      bmk_post_ar_invoice: {
        Args: { b: string; c: string; p_invoice_id: string; t: string }
        Returns: string
      }
      bmk_post_ar_receipt: {
        Args: { b: string; c: string; p_id: string; t: string }
        Returns: string
      }
      bmk_post_stock_movement: {
        Args: { b: string; c: string; p_id: string; t: string }
        Returns: string
      }
      bmk_provision_company: {
        Args: {
          base_currency: string
          branch_code: string
          branch_name: string
          company_code: string
          company_name: string
          display_name: string
          group_code: string
          group_name: string
          tenant_code: string
          tenant_name: string
        }
        Returns: string
      }
      bmk_provision_tenant: {
        Args: {
          p_admin_email: string
          p_country: string
          p_ends_on: string
          p_group_code: string
          p_group_name: string
          p_modules: string[]
          p_starts_on: string
          p_tenant_code: string
          p_tenant_name: string
        }
        Returns: string
      }
      bmk_public_signup_enabled: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      bmk_reference_lists: { Args: Record<PropertyKey, never>; Returns: Json }
      bmk_renew_subscription: {
        Args: { p_ends_on: string; p_starts_on: string; p_tenant_id: string }
        Returns: string
      }
      bmk_save_account: {
        Args: {
          c: string
          p_active: boolean
          p_category: string
          p_code: string
          p_id: string
          p_name: string
          p_parent_id: string
          t: string
        }
        Returns: string
      }
      bmk_save_ap_invoice: {
        Args: {
          b: string
          c: string
          p_currency: string
          p_date: string
          p_id: string
          p_lines: Json
          p_number: string
          p_supplier_id: string
          p_tax_account_id: string
          p_tax_amount: number
          t: string
        }
        Returns: string
      }
      bmk_save_ap_payment: {
        Args: {
          b: string
          c: string
          p_allocations: Json
          p_amount: number
          p_cash_account_id: string
          p_currency: string
          p_date: string
          p_id: string
          p_number: string
          p_supplier_id: string
          t: string
        }
        Returns: string
      }
      bmk_save_ar_invoice: {
        Args: {
          b: string
          c: string
          p_currency: string
          p_customer_id: string
          p_date: string
          p_id: string
          p_lines: Json
          p_number: string
          p_tax_account_id: string
          p_tax_amount: number
          t: string
        }
        Returns: string
      }
      bmk_save_ar_receipt: {
        Args: {
          b: string
          c: string
          p_allocations: Json
          p_amount: number
          p_cash_account_id: string
          p_currency: string
          p_customer_id: string
          p_date: string
          p_id: string
          p_number: string
          t: string
        }
        Returns: string
      }
      bmk_save_budget: {
        Args: {
          c: string
          p_code: string
          p_fiscal_year_id: string
          p_id: string
          p_ledger_id: string
          p_lines: Json
          p_name: string
          p_name_ar: string
          p_name_en: string
          p_status: string
          t: string
        }
        Returns: string
      }
      bmk_save_cash_account: {
        Args: {
          c: string
          p_active: boolean
          p_code: string
          p_currency: string
          p_gl_account_id: string
          p_id: string
          p_name: string
          t: string
        }
        Returns: string
      }
      bmk_save_customer: {
        Args: {
          c: string
          p_active: boolean
          p_code: string
          p_currency: string
          p_id: string
          p_name: string
          p_payment_term_id: string
          p_receivable_account_id: string
          p_tax: string
          t: string
        }
        Returns: string
      }
      bmk_save_exchange_rate: {
        Args: {
          c: string
          p_date: string
          p_from: string
          p_rate: number
          p_to: string
          t: string
        }
        Returns: string
      }
      bmk_save_item: {
        Args: {
          c: string
          p_active: boolean
          p_cogs_account_id: string
          p_id: string
          p_inventory_account_id: string
          p_item_type: string
          p_name: string
          p_revenue_account_id: string
          p_sku: string
          p_tracked: boolean
          p_uom_id: string
          t: string
        }
        Returns: string
      }
      bmk_save_payment_term: {
        Args: {
          c: string
          p_active: boolean
          p_code: string
          p_id: string
          p_name: string
          p_net_days: number
          t: string
        }
        Returns: string
      }
      bmk_save_supplier: {
        Args: {
          c: string
          p_active: boolean
          p_code: string
          p_currency: string
          p_id: string
          p_name: string
          p_payable_account_id: string
          p_payment_term_id: string
          p_tax: string
          t: string
        }
        Returns: string
      }
      bmk_save_tax_code: {
        Args: {
          c: string
          p_active: boolean
          p_code: string
          p_id: string
          p_name: string
          p_rate: number
          t: string
        }
        Returns: string
      }
      bmk_save_unit: {
        Args: {
          c: string
          p_active: boolean
          p_code: string
          p_id: string
          p_name: string
          t: string
        }
        Returns: string
      }
      bmk_save_warehouse: {
        Args: {
          c: string
          p_active: boolean
          p_branch_id: string
          p_code: string
          p_id: string
          p_name: string
          t: string
        }
        Returns: string
      }
      bmk_save_workflow: {
        Args: {
          c: string
          p_doc_type: string
          p_id: string
          p_module: string
          p_name: string
          p_steps: Json
          t: string
        }
        Returns: string
      }
      bmk_seed_accounts: { Args: { c: string; t: string }; Returns: number }
      bmk_session: { Args: Record<PropertyKey, never>; Returns: Json }
      bmk_set_company_modules: {
        Args: { c: string; p_enabled: string[]; t: string }
        Returns: undefined
      }
      bmk_set_company_settings: {
        Args: {
          c: string
          p_country: string
          p_fiscal_calendar: string
          p_tax_regime: string
          t: string
        }
        Returns: undefined
      }
      bmk_set_document_sequence: {
        Args: {
          c: string
          p_doc_type: string
          p_fiscal_year_id: string
          p_next_no: number
          p_pad: number
          p_prefix: string
          p_separator: string
          t: string
        }
        Returns: undefined
      }
      bmk_set_document_type: {
        Args: {
          c: string
          p_active: boolean
          p_code: string
          p_module: string
          p_name_ar: string
          p_name_en: string
          t: string
        }
        Returns: string
      }
      bmk_set_group_presentation_currency: {
        Args: { p_currency: string; p_tenant_id: string }
        Returns: undefined
      }
      bmk_set_ledger: {
        Args: {
          c: string
          p_active: boolean
          p_code: string
          p_is_leading: boolean
          p_name_ar: string
          p_name_en: string
          p_principle: string
          t: string
        }
        Returns: string
      }
      bmk_set_numbering_scheme: {
        Args: {
          c: string
          p_entity_type: string
          p_pad: number
          p_prefix: string
          p_separator: string
          p_seq_start: number
          p_suffix: string
          t: string
        }
        Returns: string
      }
      bmk_set_platform_settings: {
        Args: { p_public_signup: boolean; p_trial_days: number }
        Returns: undefined
      }
      bmk_set_splitting_config: {
        Args: {
          c: string
          p_active: boolean
          p_characteristic: string
          p_mandatory: boolean
          p_zero_balance_account_id: string
          t: string
        }
        Returns: string
      }
      bmk_set_subscription_status: {
        Args: { p_status: string; p_tenant_id: string }
        Returns: undefined
      }
      bmk_set_tax_code: {
        Args: {
          c: string
          p_account_id: string
          p_active: boolean
          p_code: string
          p_id: string
          p_kind: string
          p_name: string
          p_rate: number
          t: string
        }
        Returns: string
      }
      bmk_set_tenant_country: {
        Args: { p_country: string; p_tax_regime: string; p_tenant_id: string }
        Returns: undefined
      }
      bmk_set_tenant_modules: {
        Args: { p_modules: string[]; p_tenant_id: string }
        Returns: undefined
      }
      bmk_setup_fiscal_year: {
        Args: {
          c: string
          ends_on: string
          starts_on: string
          t: string
          year_code: string
        }
        Returns: string
      }
      bmk_signup_group:
        | {
            Args: {
              p_country: string
              p_email: string
              p_group_code: string
              p_group_name: string
              p_phone: string
              p_tenant_code: string
              p_tenant_name: string
              p_trial_days: number
            }
            Returns: string
          }
        | {
            Args: {
              p_country: string
              p_currency: string
              p_email: string
              p_group_code: string
              p_group_name: string
              p_modules: string[]
              p_name_ar: string
              p_name_en: string
              p_phone: string
              p_tenant_code: string
              p_tenant_name: string
              p_trial_days: number
            }
            Returns: string
          }
      bmk_signup_status: { Args: Record<PropertyKey, never>; Returns: Json }
      bmk_tax_workspace: { Args: { c: string; t: string }; Returns: Json }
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
      bmk_treasury_workspace: {
        Args: { b: string; c: string; t: string }
        Returns: Json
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
      bmk_trial_balance_report: {
        Args: { c: string; p_from: string; p_to: string; t: string }
        Returns: Json
      }
      bmk_upsert_country: {
        Args: {
          p_active: boolean
          p_code: string
          p_default_currency: string
          p_name_ar: string
          p_name_en: string
        }
        Returns: undefined
      }
      bmk_upsert_currency: {
        Args: {
          p_active: boolean
          p_code: string
          p_decimals: number
          p_name_ar: string
          p_name_en: string
        }
        Returns: undefined
      }
      bmk_workflow_act: {
        Args: {
          c: string
          p_action: string
          p_instance_id: string
          p_note: string
          t: string
        }
        Returns: string
      }
      bmk_workflow_start: {
        Args: {
          c: string
          p_doc_type: string
          p_entity_id: string
          p_entity_type: string
          p_module: string
          t: string
        }
        Returns: string
      }
      bmk_workflow_status: {
        Args: { c: string; p_instance_id: string; t: string }
        Returns: Json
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
