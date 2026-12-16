import {
  bidCreateSchema,
  bidCompanyHistoryQuery,
  bidListSchema,
  bidPatchSchema,
  jobListSchema,
  profileCreateSchema,
  profileListSchema,
  profilePatchSchema,
  statusPatchSchema,
  uuid,
} from "@job-bid/shared";
import { z } from "zod";
import type { endpointBinder } from "../controllers/endpoints.js";
import {
  listBids,
  listBidCompanyHistory,
  listJobs,
  listProfiles,
  readBid,
  readProfile,
} from "../repositories/workspace.js";
import {
  createBid,
  createProfile,
  deleteBid,
  deleteProfile,
  updateBid,
  updateProfile,
} from "../services/workspace.js";
import { forbidden, value } from "../utils/http.js";

export const idParam = z.object({ id: uuid });
const writeRoles = ["admin", "manager"] as const;

export function registerWorkspace(register: ReturnType<typeof endpointBinder>) {
  register(
    {
      method: "get",
      path: "/auth/me",
      tag: "Account",
      summary: "Current account",
    },
    ({ context }) => context.account,
  );
  register(
    {
      method: "get",
      path: "/profiles",
      tag: "Profiles",
      summary: "List visible profiles",
      query: profileListSchema,
      paginated: true,
    },
    ({ context, query }) => {
      if (
        query.assignedTo &&
        context.account.role !== "admin" &&
        query.assignedTo !== context.account.id
      )
        throw forbidden();
      return listProfiles(context.db, query);
    },
  );
  register(
    {
      method: "get",
      path: "/profiles/:id",
      tag: "Profiles",
      summary: "Read a profile",
      params: idParam,
    },
    ({ context, params }) => readProfile(context.db, params.id),
  );
  register(
    {
      method: "post",
      path: "/profiles",
      tag: "Profiles",
      summary: "Create a profile",
      roles: writeRoles,
      body: profileCreateSchema,
      status: 201,
    },
    ({ context, body }) => createProfile(context, body),
  );
  register(
    {
      method: "patch",
      path: "/profiles/:id",
      tag: "Profiles",
      summary: "Update a profile",
      roles: writeRoles,
      params: idParam,
      body: profilePatchSchema,
    },
    ({ context, params, body }) => updateProfile(context, params.id, body),
  );
  register(
    {
      method: "delete",
      path: "/profiles/:id",
      tag: "Profiles",
      summary: "Delete a profile",
      roles: writeRoles,
      params: idParam,
      status: 204,
    },
    ({ context, params }) => deleteProfile(context, params.id),
  );

  register(
    {
      method: "get",
      path: "/bids",
      tag: "Bids",
      summary: "List bids on visible profiles",
      query: bidListSchema,
      paginated: true,
    },
    ({ context, query }) => listBids(context.db, query),
  );
  register(
    {
      method: "get",
      path: "/bids/company-history",
      tag: "Bids",
      summary: "List prior bids for a company and profile",
      roles: writeRoles,
      query: bidCompanyHistoryQuery,
      paginated: true,
    },
    ({ context, query }) => listBidCompanyHistory(context.db, query),
  );
  register(
    {
      method: "get",
      path: "/bids/:id",
      tag: "Bids",
      summary: "Read a bid",
      params: idParam,
    },
    ({ context, params }) => readBid(context.db, params.id),
  );
  register(
    {
      method: "post",
      path: "/bids",
      tag: "Bids",
      summary: "Create a bid and its resume",
      roles: writeRoles,
      body: bidCreateSchema,
      status: 201,
    },
    ({ context, body }) => createBid(context, body),
  );
  register(
    {
      method: "patch",
      path: "/bids/:id",
      tag: "Bids",
      summary: "Update a bid",
      roles: writeRoles,
      params: idParam,
      body: bidPatchSchema,
    },
    ({ context, params, body }) => updateBid(context, params.id, body),
  );
  register(
    {
      method: "patch",
      path: "/bids/:id/status",
      tag: "Bids",
      summary: "Update a bid status",
      roles: writeRoles,
      params: idParam,
      body: statusPatchSchema,
    },
    ({ context, params, body }) => updateBid(context, params.id, body),
  );
  register(
    {
      method: "delete",
      path: "/bids/:id",
      tag: "Bids",
      summary: "Delete a bid and its resume",
      roles: writeRoles,
      params: idParam,
      status: 204,
    },
    ({ context, params }) => deleteBid(context, params.id),
  );

  register(
    {
      method: "get",
      path: "/bid-statuses",
      tag: "Bids",
      summary: "List available bid statuses",
    },
    async ({ context }) =>
      value(
        await context.db.from("bid_statuses").select("id,type").order("id"),
      ),
  );
  register(
    {
      method: "get",
      path: "/jobs",
      tag: "Jobs",
      summary: "List jobs",
      query: jobListSchema,
      paginated: true,
    },
    ({ context, query }) => listJobs(context.db, query),
  );
  register(
    {
      method: "get",
      path: "/jobs/:id",
      tag: "Jobs",
      summary: "Read a job",
      params: idParam,
    },
    async ({ context, params }) =>
      value(
        await context.db
          .from("jobs")
          .select("*")
          .eq("id", params.id)
          .maybeSingle(),
        "Job",
      ),
  );
  register(
    {
      method: "get",
      path: "/resumes/:id",
      tag: "Resumes",
      summary: "Read a visible bid's resume",
      params: idParam,
    },
    async ({ context, params }) =>
      value(
        await context.db
          .from("resumes")
          .select("*")
          .eq("id", params.id)
          .maybeSingle(),
        "Resume",
      ),
  );
}
