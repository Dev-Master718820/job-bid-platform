import type {
  bidCreateSchema,
  bidPatchSchema,
  profileCreateSchema,
  profilePatchSchema,
} from "@job-bid/shared";
import type { z } from "zod";
import type { Context } from "../middlewares/access.js";
import { readBid, readProfile } from "../repositories/workspace.js";
import { databaseError, forbidden, value } from "../utils/http.js";

async function requireProfileWriteAccess(context: Context, id: string) {
  if (context.account.role === "bidder") throw forbidden();
  return readProfile(context.db, id);
}

export async function createProfile(
  context: Context,
  input: z.infer<typeof profileCreateSchema>,
) {
  return value(
    await context.db.rpc("create_profile", { profile_data: input }),
    "Profile",
  );
}

export async function updateProfile(
  context: Context,
  id: string,
  input: z.infer<typeof profilePatchSchema>,
) {
  await requireProfileWriteAccess(context, id);
  return value(
    await context.db
      .from("profiles")
      .update(input)
      .eq("id", id)
      .select()
      .maybeSingle(),
    "Profile",
  );
}

export async function deleteProfile(context: Context, id: string) {
  await requireProfileWriteAccess(context, id);
  const { error } = await context.db.rpc("delete_profile", { profile_id: id });
  if (error) databaseError(error);
}

export async function createBid(
  context: Context,
  input: z.infer<typeof bidCreateSchema>,
) {
  await requireProfileWriteAccess(context, input.profile_id);
  if (
    context.account.role !== "admin" &&
    input.user_id &&
    input.user_id !== context.account.id
  ) {
    throw forbidden("Managers can create bids only under their own account.");
  }
  const created = value(
    await context.db.rpc("create_bid_details", {
      profile_id: input.profile_id,
      job_id: input.job_id,
      resume_content: input.resume_content,
      bid_datetime: input.datetime,
      bid_status_id: input.status_id,
      for_user_id: input.user_id,
    }),
    "Bid",
  );
  return readBid(context.db, created.id);
}

export async function updateBid(
  context: Context,
  id: string,
  input: z.infer<typeof bidPatchSchema>,
) {
  if (
    context.account.role === "bidder" ||
    (context.account.role !== "admin" && input.user_id !== undefined)
  ) {
    throw forbidden();
  }
  if (input.profile_id)
    await requireProfileWriteAccess(context, input.profile_id);
  value(
    await context.db
      .from("bids")
      .update(input)
      .eq("id", id)
      .select("id")
      .maybeSingle(),
    "Bid",
  );
  return readBid(context.db, id);
}

export async function deleteBid(context: Context, id: string) {
  if (context.account.role === "bidder") throw forbidden();
  value(
    await context.db
      .from("bids")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle(),
    "Bid",
  );
}
