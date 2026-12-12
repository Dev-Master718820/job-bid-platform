import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { clientEnv } from "@/lib/env";

export async function proxy(request: NextRequest) {
  const { supabaseUrl, publishableKey } = clientEnv();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl, publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(updates) {
        for (const { name, value } of updates) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of updates) {
          response.cookies.set(name, value, {
            ...options,
            secure: process.env.NODE_ENV === "production",
          });
        }
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) {
    const redirect = NextResponse.redirect(new URL("/signin", request.url));
    for (const cookie of response.cookies.getAll())
      redirect.cookies.set(cookie);
    return redirect;
  }
  return response;
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/profiles/:path*",
    "/job-tracker/:path*",
    "/resume-generator/:path*",
    "/job-board/:path*",
    "/admin/:path*",
  ],
};
