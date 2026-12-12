import type { DatabaseClient } from "../config/supabase.js";
import { page, range, searchFilter } from "./query.js";
import type { ListQuery } from "./query.js";

export async function listUsers(db: DatabaseClient, query: ListQuery) {
  let request = db.from("users").select("*, roles(name)", { count: "exact" });
  if (query.search)
    request = request.or(
      searchFilter(query.search, ["name", "email", "status"]),
    );
  return page(
    await request
      .order(query.sortBy, { ascending: query.sortOrder === "asc" })
      .order("id")
      .range(...range(query)),
    query,
  );
}

export async function listRoles(db: DatabaseClient, query: ListQuery) {
  let request = db
    .from("roles")
    .select("*", { count: "exact" })
    .in("name", ["admin", "manager", "bidder"]);
  if (query.search) request = request.or(searchFilter(query.search, ["name"]));
  return page(
    await request
      .order(query.sortBy, { ascending: query.sortOrder === "asc" })
      .order("id")
      .range(...range(query)),
    query,
  );
}

export async function listAssignments(db: DatabaseClient, query: ListQuery) {
  let request = db
    .from("user_profiles")
    .select(
      "*, users(name,email), profiles(name), matched_user:users(), matched_profile:profiles()",
      { count: "exact" },
    );
  if (query.search) {
    request = request
      .or(searchFilter(query.search, ["name", "email"]), {
        referencedTable: "matched_user",
      })
      .or(searchFilter(query.search, ["name"]), {
        referencedTable: "matched_profile",
      })
      .or("matched_user.not.is.null,matched_profile.not.is.null");
  }
  const result = await request
    .order(query.sortBy, { ascending: query.sortOrder === "asc" })
    .order("user_id")
    .order("profile_id")
    .range(...range(query));
  return page(result, query);
}

export async function listStatuses(db: DatabaseClient, query: ListQuery) {
  let request = db.from("bid_statuses").select("*", { count: "exact" });
  if (query.search) request = request.or(searchFilter(query.search, ["type"]));
  return page(
    await request
      .order(query.sortBy, { ascending: query.sortOrder === "asc" })
      .order("id")
      .range(...range(query)),
    query,
  );
}

export async function listBlacklist(db: DatabaseClient, query: ListQuery) {
  let request = db.from("blacklist_companies").select("*", { count: "exact" });
  if (query.search) request = request.or(searchFilter(query.search, ["name"]));
  return page(
    await request
      .order(query.sortBy, { ascending: query.sortOrder === "asc" })
      .order("id")
      .range(...range(query)),
    query,
  );
}

export async function listResumes(db: DatabaseClient, query: ListQuery) {
  let request = db.from("resumes").select("*", { count: "exact" });
  if (query.search) {
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(query.search)) {
      return {
        rows: [],
        pagination: {
          page: query.page,
          limit: query.limit,
          total: 0,
          totalPages: 0,
        },
      };
    }
    request = request.eq("id", query.search);
  }
  return page(
    await request
      .order(query.sortBy, { ascending: query.sortOrder === "asc" })
      .order("id")
      .range(...range(query)),
    query,
  );
}
