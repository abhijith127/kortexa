import type { SupabaseIdentity } from "../auth/session";

declare module "hono" {
  interface ContextVariableMap {
    userId: number;
    authUser: SupabaseIdentity;
  }
}
