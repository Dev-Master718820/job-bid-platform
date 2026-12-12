import { redirect } from "next/navigation";
import { serverAuth } from "@/lib/supabase/server";
export default async function Home() {
  const { auth } = await serverAuth();
  const { data } = await auth.getClaims();
  redirect(data?.claims.sub ? "/dashboard" : "/signin");
}
