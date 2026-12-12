import {
  assignmentSchema,
  bidStatusSchema,
  blacklistSchema,
  jobListSchema,
  jobPatchSchema,
  jobSchema,
  pageQuery,
  resumePatchSchema,
  userCreateSchema,
  userPatchSchema,
  userRoleSchema,
  userStatusSchema,
  uuid,
} from "@job-bid/shared";
import { z } from "zod";
import type { endpointBinder } from "../controllers/endpoints.js";
import {
  listAssignments,
  listBlacklist,
  listResumes,
  listRoles,
  listStatuses,
  listUsers,
} from "../repositories/admin.js";
import { listJobs } from "../repositories/workspace.js";
import {
  addUser,
  deleteUser,
  getUser,
  patchUser,
  setUserRole,
  setUserStatus,
} from "../services/admin.js";
import { value } from "../utils/http.js";
import { idParam } from "./workspace.js";

const lookupId = z.object({
  id: z.coerce.number().int().positive().max(2147483647),
});
const assignmentParams = z.object({ userId: uuid, profileId: uuid });
const namedList = pageQuery.extend({
  sortBy: z.enum(["name", "created_at"]).default("name"),
});
const userList = pageQuery.extend({
  sortBy: z.enum(["name", "email", "status", "created_at"]).default("name"),
});
const rolesList = pageQuery.extend({
  sortBy: z.enum(["name", "id"]).default("name"),
});
const assignmentsList = pageQuery.extend({
  sortBy: z.enum(["user_id", "profile_id", "created_at"]).default("created_at"),
});
const statusesList = pageQuery.extend({
  sortBy: z.enum(["id", "type"]).default("id"),
});
const resumesList = pageQuery.extend({
  sortBy: z.enum(["id", "created_at", "updated_at"]).default("created_at"),
});
const admin = ["admin"] as const;

export function registerAdmin(register: ReturnType<typeof endpointBinder>) {
  const settings = { tag: "Admin", roles: admin };
  register(
    {
      ...settings,
      method: "get",
      path: "/admin/users",
      summary: "List users",
      query: userList,
      paginated: true,
    },
    ({ context, query }) => listUsers(context.db, query),
  );
  register(
    {
      ...settings,
      method: "get",
      path: "/admin/users/:id",
      summary: "Read an account",
      params: idParam,
    },
    ({ context, params }) => getUser(context, params.id),
  );
  register(
    {
      ...settings,
      method: "post",
      path: "/admin/users",
      summary: "Create a confirmed bidder identity",
      body: userCreateSchema,
      status: 201,
    },
    ({ context, body }) => addUser(context, body),
  );
  register(
    {
      ...settings,
      method: "patch",
      path: "/admin/users/:id",
      summary: "Update a name or Auth email",
      params: idParam,
      body: userPatchSchema,
    },
    ({ context, params, body }) => patchUser(context, params.id, body),
  );
  register(
    {
      ...settings,
      method: "patch",
      path: "/admin/users/:id/role",
      summary: "Change another account's role",
      params: idParam,
      body: userRoleSchema,
    },
    ({ context, params, body }) => setUserRole(context, params.id, body.role),
  );
  register(
    {
      ...settings,
      method: "patch",
      path: "/admin/users/:id/status",
      summary: "Change another account's status",
      params: idParam,
      body: userStatusSchema,
    },
    ({ context, params, body }) =>
      setUserStatus(context, params.id, body.status),
  );
  register(
    {
      ...settings,
      method: "delete",
      path: "/admin/users/:id",
      summary: "Hard-delete an eligible Auth account",
      params: idParam,
      status: 204,
    },
    ({ context, params }) => deleteUser(context, params.id),
  );

  register(
    {
      ...settings,
      method: "get",
      path: "/admin/roles",
      summary: "List system roles",
      query: rolesList,
      paginated: true,
    },
    ({ context, query }) => listRoles(context.db, query),
  );
  register(
    {
      ...settings,
      method: "get",
      path: "/admin/roles/:id",
      summary: "Read a system role",
      params: lookupId,
    },
    async ({ context, params }) =>
      value(
        await context.db
          .from("roles")
          .select("*")
          .eq("id", params.id)
          .in("name", ["admin", "manager", "bidder"])
          .maybeSingle(),
        "Role",
      ),
  );

  register(
    {
      ...settings,
      method: "get",
      path: "/admin/user-profiles",
      summary: "List assignments",
      query: assignmentsList,
      paginated: true,
    },
    ({ context, query }) => listAssignments(context.db, query),
  );
  register(
    {
      ...settings,
      method: "post",
      path: "/admin/user-profiles",
      summary: "Assign a profile",
      body: assignmentSchema,
      status: 201,
    },
    async ({ context, body }) =>
      value(
        await context.db.from("user_profiles").insert(body).select().single(),
        "Assignment",
      ),
  );
  register(
    {
      ...settings,
      method: "delete",
      path: "/admin/user-profiles/:userId/:profileId",
      summary: "Remove an assignment",
      params: assignmentParams,
      status: 204,
    },
    async ({ context, params }) =>
      value(
        await context.db
          .from("user_profiles")
          .delete()
          .eq("user_id", params.userId)
          .eq("profile_id", params.profileId)
          .select("user_id")
          .maybeSingle(),
        "Assignment",
      ),
  );

  register(
    {
      ...settings,
      method: "get",
      path: "/admin/bid-statuses",
      summary: "List all statuses",
      query: statusesList,
      paginated: true,
    },
    ({ context, query }) => listStatuses(context.db, query),
  );
  register(
    {
      ...settings,
      method: "get",
      path: "/admin/bid-statuses/:id",
      summary: "Read a status",
      params: lookupId,
    },
    async ({ context, params }) =>
      value(
        await context.db
          .from("bid_statuses")
          .select("*")
          .eq("id", params.id)
          .maybeSingle(),
        "Status",
      ),
  );
  register(
    {
      ...settings,
      method: "post",
      path: "/admin/bid-statuses",
      summary: "Create a status",
      body: bidStatusSchema,
      status: 201,
    },
    async ({ context, body }) =>
      value(
        await context.db.from("bid_statuses").insert(body).select().single(),
        "Status",
      ),
  );
  register(
    {
      ...settings,
      method: "patch",
      path: "/admin/bid-statuses/:id",
      summary: "Rename an unused status",
      params: lookupId,
      body: bidStatusSchema,
    },
    async ({ context, params, body }) =>
      value(
        await context.db
          .from("bid_statuses")
          .update(body)
          .eq("id", params.id)
          .select()
          .maybeSingle(),
        "Status",
      ),
  );
  register(
    {
      ...settings,
      method: "delete",
      path: "/admin/bid-statuses/:id",
      summary: "Delete an unused status",
      params: lookupId,
      status: 204,
    },
    async ({ context, params }) =>
      value(
        await context.db
          .from("bid_statuses")
          .delete()
          .eq("id", params.id)
          .select("id")
          .maybeSingle(),
        "Status",
      ),
  );

  register(
    {
      ...settings,
      method: "get",
      path: "/admin/jobs",
      summary: "List jobs for administration",
      query: jobListSchema,
      paginated: true,
    },
    ({ context, query }) => listJobs(context.db, query),
  );
  register(
    {
      ...settings,
      method: "get",
      path: "/admin/jobs/:id",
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
      ...settings,
      method: "post",
      path: "/admin/jobs",
      summary: "Create a job",
      body: jobSchema,
      status: 201,
    },
    async ({ context, body }) =>
      value(
        await context.db.from("jobs").insert(body).select().single(),
        "Job",
      ),
  );
  register(
    {
      ...settings,
      method: "patch",
      path: "/admin/jobs/:id",
      summary: "Update a job",
      params: idParam,
      body: jobPatchSchema,
    },
    async ({ context, params, body }) =>
      value(
        await context.db
          .from("jobs")
          .update(body)
          .eq("id", params.id)
          .select()
          .maybeSingle(),
        "Job",
      ),
  );
  register(
    {
      ...settings,
      method: "delete",
      path: "/admin/jobs/:id",
      summary: "Delete an unreferenced job",
      params: idParam,
      status: 204,
    },
    async ({ context, params }) =>
      value(
        await context.db
          .from("jobs")
          .delete()
          .eq("id", params.id)
          .select("id")
          .maybeSingle(),
        "Job",
      ),
  );

  register(
    {
      ...settings,
      method: "get",
      path: "/admin/resumes",
      summary: "List bid resumes",
      query: resumesList,
      paginated: true,
    },
    ({ context, query }) => listResumes(context.db, query),
  );
  register(
    {
      ...settings,
      method: "get",
      path: "/admin/resumes/:id",
      summary: "Read a resume",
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
  register(
    {
      ...settings,
      method: "patch",
      path: "/admin/resumes/:id",
      summary: "Edit resume content",
      params: idParam,
      body: resumePatchSchema,
    },
    async ({ context, params, body }) =>
      value(
        await context.db
          .from("resumes")
          .update(body)
          .eq("id", params.id)
          .select()
          .maybeSingle(),
        "Resume",
      ),
  );

  register(
    {
      ...settings,
      method: "get",
      path: "/admin/blacklist-companies",
      summary: "List blacklisted companies",
      query: namedList,
      paginated: true,
    },
    ({ context, query }) => listBlacklist(context.db, query),
  );
  register(
    {
      ...settings,
      method: "get",
      path: "/admin/blacklist-companies/:id",
      summary: "Read a blacklist entry",
      params: idParam,
    },
    async ({ context, params }) =>
      value(
        await context.db
          .from("blacklist_companies")
          .select("*")
          .eq("id", params.id)
          .maybeSingle(),
        "Blacklist entry",
      ),
  );
  register(
    {
      ...settings,
      method: "post",
      path: "/admin/blacklist-companies",
      summary: "Blacklist a company",
      body: blacklistSchema,
      status: 201,
    },
    async ({ context, body }) =>
      value(
        await context.db
          .from("blacklist_companies")
          .insert(body)
          .select()
          .single(),
        "Blacklist entry",
      ),
  );
  register(
    {
      ...settings,
      method: "patch",
      path: "/admin/blacklist-companies/:id",
      summary: "Update a blacklist entry",
      params: idParam,
      body: blacklistSchema,
    },
    async ({ context, params, body }) =>
      value(
        await context.db
          .from("blacklist_companies")
          .update(body)
          .eq("id", params.id)
          .select()
          .maybeSingle(),
        "Blacklist entry",
      ),
  );
  register(
    {
      ...settings,
      method: "delete",
      path: "/admin/blacklist-companies/:id",
      summary: "Remove a blacklist entry",
      params: idParam,
      status: 204,
    },
    async ({ context, params }) =>
      value(
        await context.db
          .from("blacklist_companies")
          .delete()
          .eq("id", params.id)
          .select("id")
          .maybeSingle(),
        "Blacklist entry",
      ),
  );
}
