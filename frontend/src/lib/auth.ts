import type { ApiSuccess, CurrentAccount } from "@job-bid/shared";
import { redirect } from "next/navigation";
import { cache } from "react";
import { ApiError, apiRequest } from "@/lib/api/client";
import { serverAuth } from "@/lib/supabase/server";

export const requireAccount = cache(async (): Promise<CurrentAccount> => {
  const { auth } = await serverAuth();
  const { data } = await auth.getSession();
  if (!data.session) redirect("/signin");
  try {
    return (
      await apiRequest<ApiSuccess<CurrentAccount>>(
        "/auth/me",
        data.session.access_token,
      )
    ).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 403)
      redirect("/signin?notice=unavailable");
    if (error instanceof ApiError && error.status === 401)
      redirect("/signin?notice=expired");
    throw error;
  }
});
