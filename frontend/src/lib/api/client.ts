import type { ApiFailure, ApiPage, ApiSuccess } from "@job-bid/shared";
import { clientEnv } from "@/lib/env";
import { browserAuth } from "@/lib/supabase/browser";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
type Options = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
};

export async function apiRequest<T>(
  path: string,
  token: string,
  options: Options = {},
): Promise<T> {
  const response = await fetch(
    `${clientEnv().apiUrl.replace(/\/$/, "")}${path}`,
    {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body !== undefined && {
          "Content-Type": "application/json",
        }),
      },
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
      cache: "no-store",
    },
  );
  if (response.status === 204) return undefined as T;
  const result = (await response.json().catch(() => null)) as
    T | ApiFailure | null;
  if (!response.ok || !result) {
    const failure =
      result && "error" in (result as ApiFailure)
        ? (result as ApiFailure).error
        : null;
    throw new ApiError(
      response.status,
      failure?.code ?? "REQUEST_FAILED",
      failure?.message ?? "The service could not complete the request.",
    );
  }
  return result as T;
}

async function authenticated<T>(path: string, options?: Options): Promise<T> {
  const auth = browserAuth().auth;
  const initial = await auth.getSession();
  if (initial.data.session) {
    try {
      return await apiRequest<T>(
        path,
        initial.data.session.access_token,
        options,
      );
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
    }
  }
  const refreshed = await auth.refreshSession();
  if (refreshed.data.session) {
    try {
      return await apiRequest<T>(
        path,
        refreshed.data.session.access_token,
        options,
      );
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
    }
  }
  await auth.signOut({ scope: "local" });
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Reload to discard the previous account’s protected layout.
  window.location.assign("/signin?notice=expired");
  throw new ApiError(401, "INVALID_SESSION", "Your session has expired.");
}

export function queryString(
  query: Record<string, string | number | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : "";
}

export const api = {
  async data<T>(path: string, options?: Options) {
    const result = await authenticated<ApiSuccess<T> | undefined>(
      path,
      options,
    );
    return result?.data as T;
  },
  page<T>(
    path: string,
    query: Record<string, string | number | undefined>,
    signal?: AbortSignal,
  ) {
    return authenticated<ApiPage<T>>(`${path}${queryString(query)}`, {
      signal,
    });
  },
};
