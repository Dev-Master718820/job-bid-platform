"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useTheme } from "next-themes";
import { Toaster } from "sonner";
import { ApiError } from "@/lib/api/client";
import { browserAuth } from "@/lib/supabase/browser";

export function QueryProvider({ children }: { children: ReactNode }) {
  const { resolvedTheme } = useTheme();
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 20_000,
            refetchOnWindowFocus: true,
            retry: (count, error) =>
              count < 1 &&
              (!(error instanceof ApiError) || error.status >= 500),
          },
        },
      }),
  );
  useEffect(() => {
    let identity: string | undefined;
    const {
      data: { subscription },
    } = browserAuth().auth.onAuthStateChange((event, session) => {
      const next = session?.user.id;
      if (event === "SIGNED_OUT" || (identity && next !== identity))
        client.clear();
      identity = next;
    });
    return () => subscription.unsubscribe();
  }, [client]);

  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster
        theme={resolvedTheme === "dark" ? "dark" : "light"}
        richColors
        closeButton
        position="bottom-right"
      />
    </QueryClientProvider>
  );
}
