import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { clientEnv } from "@/lib/env";

export async function serverAuth() {
  const jar = await cookies();
  const { supabaseUrl, publishableKey } = clientEnv();
  return createServerClient(supabaseUrl, publishableKey, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (updates) => {
        try {
          for (const { name, value, options } of updates) {
            jar.set(name, value, {
              ...options,
              secure: process.env.NODE_ENV === "production",
            });
          }
        } catch {
          // The proxy refreshes cookies for Server Components.
        }
      },
    },
  });
}
