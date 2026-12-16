import type {
  CreateBidInput,
  UpdateBidInput,
  profileCreateSchema,
  profilePatchSchema,
} from "@job-bid/shared";
import type { z } from "zod";
import type { Context } from "../middlewares/access.js";
import { readBid, readProfile } from "../repositories/workspace.js";
import { databaseError, forbidden, HttpError, value } from "../utils/http.js";

const profileLinkFields = [
  "linkedin_url",
  "github_url",
  "website_url",
] as const;

function profileLinksUnavailable(): never {
  throw new HttpError(
    503,
    "PROFILE_LINKS_UNAVAILABLE",
    "Profile links are unavailable until the administrator applies the Supabase profile links migration (20261215000100).",
  );
}

async function requireProfileWriteAccess(context: Context, id: string) {
  if (context.account.role === "bidder") throw forbidden();
  return readProfile(context.db, id);
}

export async function createProfile(
  context: Context,
  input: z.infer<typeof profileCreateSchema>,
) {
  if (profileLinkFields.some((field) => input[field])) {
    // The old create_profile RPC would silently ignore JSON keys it cannot store.
    const { error } = await context.db
      .from("profiles")
      .select("linkedin_url,github_url,website_url")
      .limit(0);
    if (error?.code === "42703" || error?.code === "PGRST204")
      profileLinksUnavailable();
    if (error) databaseError(error);
  }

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
  const profile = await requireProfileWriteAccess(context, id);
  const changes = { ...input };
  for (const field of profileLinkFields) {
    if (Object.hasOwn(profile, field) || changes[field] === undefined) continue;
    if (changes[field] !== null) profileLinksUnavailable();
    delete changes[field];
  }
  if (!Object.keys(changes).length) return profile;

  const result = await context.db
    .from("profiles")
    .update(changes)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (
    (result.error?.code === "PGRST204" || result.error?.code === "42703") &&
    profileLinkFields.some((field) => result.error?.message.includes(field))
  )
    profileLinksUnavailable();
  return value(result, "Profile");
}

export async function deleteProfile(context: Context, id: string) {
  await requireProfileWriteAccess(context, id);
  const { error } = await context.db.rpc("delete_profile", { profile_id: id });
  if (error) databaseError(error);
}

export async function createBid(context: Context, input: CreateBidInput) {
  await requireProfileWriteAccess(context, input.profile_id);
  const args = {
    profile_id: input.profile_id,
    company: input.company,
    role: input.role,
    job_description: input.job_description ?? undefined,
    job_url: input.job_url ?? undefined,
    resume_content: input.resume_content,
    bid_status_id: input.status_id,
  };
  const result =
    input.allow_duplicate === undefined
      ? await context.db.rpc("create_manual_bid", args)
      : await context.db.rpc("create_manual_bid_with_history", {
          ...args,
          allow_duplicate: input.allow_duplicate,
        });
  if (result.error?.code === "PBD01")
    throw new HttpError(
      409,
      "BID_HISTORY_EXISTS",
      "A prior bid exists for this company and profile. Review the history before continuing.",
    );
  const created = value(result, "Bid");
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
