import { NextResponse } from "next/server";
import { serverAuth } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const { auth } = await serverAuth();
  if (code) {
    const { error } = await auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/dashboard", url));
  } else if (tokenHash && (type === "email" || type === "signup")) {
    const { error } = await auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(new URL("/dashboard", url));
  }
  return NextResponse.redirect(new URL("/signin?notice=confirmation", url));
}
