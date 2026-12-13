import type {
  CreateBidInput,
  UpdateBidInput,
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

export async function createBid(context: Context, input: CreateBidInput) {
  await requireProfileWriteAccess(context, input.profile_id);
  const created = value(
    await context.db.rpc("create_manual_bid", {
      profile_id: input.profile_id,
      company: input.company,
      role: input.role,
      job_description: input.job_description ?? undefined,
      job_url: input.job_url ?? undefined,
      resume_content: input.resume_content,
      bid_status_id: input.status_id,
    }),
    "Bid",
  );
  return readBid(context.db, created.id);
}

export async function updateBid(
  context: Context,
  id: string,
  input: UpdateBidInput,
) {
  if (context.account.role === "bidder") throw forbidden();
  if (input.profile_id)
    await requireProfileWriteAccess(context, input.profile_id);
  const { unlink_job, ...changes } = input;
  value(
    await context.db
      .from("bids")
      .update(unlink_job ? { ...changes, job_id: null } : changes)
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
