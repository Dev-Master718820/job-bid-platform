import type {
  Role,
  userCreateSchema,
  userPatchSchema,
  userStatusSchema,
} from "@job-bid/shared";
import type { z } from "zod";
import { authorize } from "../middlewares/access.js";
import type { Context } from "../middlewares/access.js";
import {
  conflict,
  databaseError,
  forbidden,
  HttpError,
  value,
} from "../utils/http.js";

function identityError(error: { status?: number; code?: string }): never {
  if (
    error.status === 422 ||
    error.code === "email_exists" ||
    error.code === "user_already_exists"
  ) {
    throw conflict(
      "The identity request was rejected. Check the email and account details.",
    );
  }
  if (error.status === 404 || error.code === "user_not_found") {
    throw new HttpError(404, "NOT_FOUND", "Identity not found.");
  }
  throw new HttpError(
    502,
    "AUTH_PROVIDER_ERROR",
    "The authentication service could not complete the request.",
  );
}

export async function getUser(context: Context, id: string) {
  return value(
    await context.db
      .from("users")
      .select("*, roles(name)")
      .eq("id", id)
      .maybeSingle(),
    "User",
  );
}

export async function addUser(
  context: Context,
  input: z.infer<typeof userCreateSchema>,
) {
  authorize(context, ["admin"]);
  const { data, error } = await context.supabase.authAdmin().createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { name: input.name },
  });
  if (error) identityError(error);
  return getUser(context, data.user.id);
}

export async function patchUser(
  context: Context,
  id: string,
  input: z.infer<typeof userPatchSchema>,
) {
  authorize(context, ["admin"]);
  if ("email" in input) {
    await getUser(context, id);
    const { error } = await context.supabase
      .authAdmin()
      .updateUserById(id, { email: input.email });
    if (error) identityError(error);
    return getUser(context, id);
  }

  return value(
    await context.db
      .from("users")
      .update({ name: input.name })
      .eq("id", id)
      .select("*, roles(name)")
      .maybeSingle(),
    "User",
  );
}

export async function setUserRole(context: Context, id: string, role: Role) {
  authorize(context, ["admin"]);
  if (id === context.account.id)
    throw forbidden("You cannot change your own role.");
  const target = value(
    await context.db.from("roles").select("id").eq("name", role).maybeSingle(),
    "Role",
  );
  return value(
    await context.db
      .from("users")
      .update({ role_id: target.id })
      .eq("id", id)
      .select("*, roles(name)")
      .maybeSingle(),
    "User",
  );
}

export async function setUserStatus(
  context: Context,
  id: string,
  status: z.infer<typeof userStatusSchema>["status"],
) {
  authorize(context, ["admin"]);
  if (id === context.account.id)
    throw forbidden("You cannot change your own account status.");
  return value(
    await context.db
      .from("users")
      .update({ status })
      .eq("id", id)
      .select("*, roles(name)")
      .maybeSingle(),
    "User",
  );
}

export async function deleteUser(context: Context, id: string) {
  authorize(context, ["admin"]);
  const user = await getUser(context, id);
  if (user.status === "active" && user.roles?.name === "admin") {
    const admins = await context.db
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("status", "active")
      .eq("role_id", user.role_id);
    if (admins.error) databaseError(admins.error);
    if ((admins.count ?? 0) <= 1)
      throw conflict("At least one active administrator must remain.");
  }
  const bids = await context.db
    .from("bids")
    .select("id", { count: "exact", head: true })
    .eq("user_id", id);
  if (bids.error) databaseError(bids.error);
  if ((bids.count ?? 0) > 0)
    throw conflict(
      "This account has historical bids. Deactivate the account to retain them.",
    );
  const { error } = await context.supabase.authAdmin().deleteUser(id);
  if (error) identityError(error);
}
