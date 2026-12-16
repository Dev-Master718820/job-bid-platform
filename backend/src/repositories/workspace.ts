import type {
  BidResponse,
  Row,
  bidListSchema,
  bidCompanyHistoryQuery,
  profileListSchema,
} from "@job-bid/shared";
import type { z } from "zod";
import type { DatabaseClient } from "../config/supabase.js";
import { value } from "../utils/http.js";
import { page, range, searchFilter } from "./query.js";
import type { ListQuery } from "./query.js";

export async function listProfiles(
  db: DatabaseClient,
  query: z.infer<typeof profileListSchema>,
) {
  if (query.assignedTo) {
    let request = db
      .from("profiles")
      .select("*, user_profiles!inner(user_id)", { count: "exact" })
      .eq("user_profiles.user_id", query.assignedTo);
    if (query.search)
      request = request.or(
        searchFilter(query.search, ["name", "email_address", "phone_number"]),
      );
    const result = page(
      await request
        .order(query.sortBy, { ascending: query.sortOrder === "asc" })
        .order("id")
        .range(...range(query)),
      query,
    );
    return {
      ...result,
      rows: result.rows.map(
        ({ user_profiles: _assignments, ...profile }) => profile,
      ),
    };
  }
  let request = db.from("profiles").select("*", { count: "exact" });
  if (query.search)
    request = request.or(
      searchFilter(query.search, ["name", "email_address", "phone_number"]),
    );
  return page(
    await request
      .order(query.sortBy, { ascending: query.sortOrder === "asc" })
      .order("id")
      .range(...range(query)),
    query,
  );
}

export function readProfile(
  db: DatabaseClient,
  id: string,
): PromiseLike<Row<"profiles">> {
  return db
    .from("profiles")
    .select("*")
    .eq("id", id)
    .maybeSingle()
    .then((result) => value(result, "Profile"));
}

type BidWithNames = Row<"bids"> & {
  profiles: { name: string } | null;
  bid_statuses: { type: string } | null;
};
const bidColumns = "*, profiles(name), bid_statuses(type)";

function utcTimestamp(value: string): string {
  const utc = new Date(value).toISOString();
  // Keep the database's sub-millisecond precision when present.
  const fraction = /\.(\d{4,})(?:Z|[+-])/.exec(value)?.[1];
  return fraction ? utc.replace(/\.\d{3}Z$/, `.${fraction}Z`) : utc;
}

async function enrichBids(
  db: DatabaseClient,
  bids: BidWithNames[],
): Promise<BidResponse[]> {
  if (!bids.length) return [];
  const names = value(
    await db.rpc("bid_owner_names", { bid_ids: bids.map(({ id }) => id) }),
  );
  const owners = new Map(
    names.map(({ bid_id, owner_name }) => [bid_id, owner_name]),
  );
  return bids.map(({ profiles, bid_statuses, ...bid }) => ({
    ...bid,
    datetime: utcTimestamp(bid.datetime),
    created_at: utcTimestamp(bid.created_at),
    updated_at: utcTimestamp(bid.updated_at),
    profile_name: profiles?.name ?? null,
    status_type: bid_statuses?.type ?? null,
    owner_name: owners.get(bid.id) ?? null,
  }));
}

export async function listBids(
  db: DatabaseClient,
  query: z.infer<typeof bidListSchema>,
) {
  let request = db.from("bids").select(bidColumns, { count: "exact" });
  if (query.search)
    request = request.or(
      searchFilter(query.search, ["company", "role", "job_url"]),
    );
  if (query.profileId) request = request.eq("profile_id", query.profileId);
  if (query.statusId) request = request.eq("status_id", query.statusId);
  if (query.from) request = request.gte("datetime", query.from);
  if (query.to) request = request.lt("datetime", query.to);
  const result = page(
    await request
      .order(query.sortBy, { ascending: query.sortOrder === "asc" })
      .order("id")
      .range(...range(query)),
    query,
  );
  return { ...result, rows: await enrichBids(db, result.rows) };
}

export async function listBidCompanyHistory(
  db: DatabaseClient,
  query: z.infer<typeof bidCompanyHistoryQuery>,
) {
  return page(
    await db
      .rpc(
        "bid_company_history",
        {
          target_profile: query.profileId,
          target_company: query.company,
        },
        { count: "exact" },
      )
      .order("datetime", { ascending: false })
      .order("id")
      .range(...range(query)),
    query,
  );
}

export async function readBid(db: DatabaseClient, id: string) {
  const row = value(
    await db.from("bids").select(bidColumns).eq("id", id).maybeSingle(),
    "Bid",
  );
  return (await enrichBids(db, [row]))[0];
}

export async function listJobs(db: DatabaseClient, query: ListQuery) {
  let request = db.from("jobs").select("*", { count: "exact" });
  if (query.search)
    request = request.or(
      searchFilter(query.search, ["company", "role", "location"]),
    );
  return page(
    await request
      .order(query.sortBy, { ascending: query.sortOrder === "asc" })
      .order("id")
      .range(...range(query)),
    query,
  );
}
