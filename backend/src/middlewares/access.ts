import { accountStatusSchema, roleSchema } from "@job-bid/shared";
import type { CurrentAccount, Role } from "@job-bid/shared";
import type { RequestHandler } from "express";
import type { DatabaseClient, SupabaseAccess } from "../config/supabase.js";
import { databaseError, forbidden, HttpError } from "../utils/http.js";

export type Context = {
  account: CurrentAccount;
  db: DatabaseClient;
  supabase: SupabaseAccess;
};
declare module "express-serve-static-core" {
  interface Locals {
    context: Context;
  }
}

export function authenticate(supabase: SupabaseAccess): RequestHandler {
  return async (request, response, next) => {
    const token = /^Bearer ([^\s,]+)$/i.exec(
      request.get("Authorization") ?? "",
    )?.[1];
    if (!token || token.length > 8192)
      throw new HttpError(401, "UNAUTHENTICATED", "Sign in to continue.");
    const identity = await supabase.verify(token);
    if (!identity)
      throw new HttpError(
        401,
        "INVALID_SESSION",
        "Your session is invalid or expired.",
      );
    const db = supabase.scoped(token);
    const { data, error } = await db.rpc("current_account").maybeSingle();
    if (error) databaseError(error);
    if (
      !data ||
      data.id !== identity ||
      data.status !== "active" ||
      !roleSchema.safeParse(data.role).success
    ) {
      throw forbidden(
        "Your application account is inactive, suspended, or unavailable.",
      );
    }
    response.locals.context = {
      account: {
        ...data,
        role: roleSchema.parse(data.role),
        status: accountStatusSchema.parse(data.status),
      },
      db,
      supabase,
    };
    next();
  };
}

export function authorize(context: Context, roles?: readonly Role[]) {
  if (roles && !roles.includes(context.account.role)) throw forbidden();
}
