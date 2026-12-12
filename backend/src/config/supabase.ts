import { createClient, isAuthRetryableFetchError } from "@supabase/supabase-js";
import type { Logger } from "pino";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@job-bid/shared";
import type { Env } from "./env.js";
import { HttpError } from "../utils/http.js";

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

function tokenIssuerMatches(token: string, expectedIssuer: string) {
  // For diagnostics only. Supabase still verifies every token before granting access.
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return undefined;
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    if (
      typeof claims === "object" &&
      claims !== null &&
      "iss" in claims &&
      typeof claims.iss === "string"
    ) {
      return claims.iss === expectedIssuer;
    }
  } catch {
    return undefined;
  }
}

export function createSupabaseAccess(
  env: Env,
  logger?: Pick<Logger, "warn">,
): SupabaseAccess {
  const supabaseOrigin = new URL(env.url).origin;
  const expectedIssuer = `${env.url.replace(/\/+$/, "")}/auth/v1`;
  return {
    async verify(token) {
      const client = createClient<Database>(env.url, env.publishableKey, {
        auth,
      });
      const { data, error } = await client.auth.getUser(token);
      if (!error) return data.user.id;

      const invalidKey =
        error.code === "invalid_api_key" ||
        error.message.trim().toLowerCase() === "invalid api key";
      logger?.warn(
        {
          supabaseOrigin,
          upstreamStatus: error.status,
          upstreamCode: invalidKey
            ? "invalid_api_key"
            : error.code?.match(/^[a-z0-9_]{1,64}$/)?.[0],
          issuerMatchesConfiguredProject: tokenIssuerMatches(
            token,
            expectedIssuer,
          ),
        },
        "Supabase session verification failed",
      );

      if (invalidKey) {
        throw new HttpError(
          503,
          "AUTH_CONFIGURATION_ERROR",
          "Job Bid could not verify your session. Contact your administrator.",
        );
      }
      if (
        isAuthRetryableFetchError(error) ||
        error.status === 429 ||
        (error.status ?? 0) >= 500
      ) {
        throw new HttpError(
          503,
          "AUTH_UNAVAILABLE",
          "Session verification is temporarily unavailable. Please try again.",
        );
      }
      return null;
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
