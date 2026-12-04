
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "favorites": {
                  Row: {
                    "category": string,"created_at": string,"name": string,"product_key": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"created_at"?: string,"name": string,"product_key": string,"user_id"?: string
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"name"?: string,"product_key"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"items": {
                  Row: {
                    "added_at": string,"category": string,"expiry_date": string | null,"expiry_source": Database["public"]['Enums']["expiry_source"],"id": string,"is_leftover": boolean,"name": string,"product_key": string,"quantity": number,"raw_name": string | null,"receipt_id": string | null,"status": Database["public"]['Enums']["item_status"],"status_changed_at": string | null,"unit": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"category": string,"expiry_date"?: string | null,"expiry_source"?: Database["public"]['Enums']["expiry_source"],"id"?: string,"is_leftover"?: boolean,"name": string,"product_key": string,"quantity"?: number,"raw_name"?: string | null,"receipt_id"?: string | null,"status"?: Database["public"]['Enums']["item_status"],"status_changed_at"?: string | null,"unit"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "added_at"?: string,"category"?: string,"expiry_date"?: string | null,"expiry_source"?: Database["public"]['Enums']["expiry_source"],"id"?: string,"is_leftover"?: boolean,"name"?: string,"product_key"?: string,"quantity"?: number,"raw_name"?: string | null,"receipt_id"?: string | null,"status"?: Database["public"]['Enums']["item_status"],"status_changed_at"?: string | null,"unit"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "items_receipt_id_fkey"
      columns: ["receipt_id"]
isOneToOne: false
      referencedRelation: "receipts"
      referencedColumns: ["id"]
    }
                  ]
                },"offers": {
                  Row: {
                    "id": number,"match_keys": (string)[],"old_price": number | null,"price": number,"store": string,"title": string,"unit": string | null,"valid_from": string,"valid_to": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"match_keys": (string)[],"old_price"?: number | null,"price": number,"store": string,"title": string,"unit"?: string | null,"valid_from": string,"valid_to": string
                  }
                  Update: {
                    "id"?: never,"match_keys"?: (string)[],"old_price"?: number | null,"price"?: number,"store"?: string,"title"?: string,"unit"?: string | null,"valid_from"?: string,"valid_to"?: string
                  }
                  Relationships: [
                    
                  ]
                },"receipts": {
                  Row: {
                    "created_at": string,"id": string,"image_path": string | null,"lines": Json | null,"purchase_date": string | null,"status": Database["public"]['Enums']["receipt_status"],"store": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"image_path"?: string | null,"lines"?: Json | null,"purchase_date"?: string | null,"status"?: Database["public"]['Enums']["receipt_status"],"store"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"image_path"?: string | null,"lines"?: Json | null,"purchase_date"?: string | null,"status"?: Database["public"]['Enums']["receipt_status"],"store"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"shopping_list": {
                  Row: {
                    "category": string,"checked": boolean,"created_at": string,"id": string,"name": string,"product_key": string,"reason": Database["public"]['Enums']["shopping_reason"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"checked"?: boolean,"created_at"?: string,"id"?: string,"name": string,"product_key": string,"reason"?: Database["public"]['Enums']["shopping_reason"],"user_id"?: string
                  }
                  Update: {
                    "category"?: string,"checked"?: boolean,"created_at"?: string,"id"?: string,"name"?: string,"product_key"?: string,"reason"?: Database["public"]['Enums']["shopping_reason"],"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "find_offers":
{ Args: { "p_product_keys": (string)[],"p_today"?: string }; Returns: {
              "discount_pct": number,"old_price": number,"price": number,"product_key": string,"store": string,"title": string,"valid_to": string
            }[]
                           },
"make_product_key":
{ Args: { "name": string }; Returns: string
                           },
"suggest_shopping_list":
{ Args: { "p_today"?: string }; Returns: {
              "category": string,"hint": string,"name": string,"product_key": string,"reason": string
            }[]
                           }
          }
          Enums: {
            "expiry_source": "manual"|"suggested","item_status": "active"|"consumed"|"wasted","receipt_status": "uploaded"|"parsed"|"failed","shopping_reason": "favorite"|"runningOut"|"frequent"|"manual"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "expiry_source": ["manual", "suggested"],"item_status": ["active", "consumed", "wasted"],"receipt_status": ["uploaded", "parsed", "failed"],"shopping_reason": ["favorite", "runningOut", "frequent", "manual"]
          }
        }
} as const
