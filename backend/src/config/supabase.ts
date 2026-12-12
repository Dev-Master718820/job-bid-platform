import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@job-bid/shared";
import type { Env } from "./env.js";

export type DatabaseClient = SupabaseClient<Database>;
export interface SupabaseAccess {
  verify(token: string): Promise<string | null>;
  scoped(token: string): DatabaseClient;
  authAdmin(): DatabaseClient["auth"]["admin"];
}
const auth = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
};

export function createSupabaseAccess(env: Env): SupabaseAccess {
  return {
    async verify(token) {
      const client = createClient<Database>(env.url, env.publishableKey, {
        auth,
      });
      const { data, error } = await client.auth.getUser(token);
      return error ? null : data.user.id;
    },
    scoped(token) {
      return createClient<Database>(env.url, env.publishableKey, {
        auth,
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
    },
    authAdmin() {
      return createClient<Database>(env.url, env.secretKey, { auth }).auth
        .admin;
    },
  };
}
