import { createBrowserClient } from "@supabase/ssr";
import { clientEnv } from "@/lib/env";

export function browserAuth() {
  const { supabaseUrl, publishableKey } = clientEnv();
  return createBrowserClient(supabaseUrl, publishableKey);
}
