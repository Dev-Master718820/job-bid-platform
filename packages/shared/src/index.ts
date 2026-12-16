import type { z } from "zod";
import type { Database } from "./database.generated.js";
import type {
  accountStatusSchema,
  bidCreateSchema,
  bidPatchSchema,
  profileSchema,
  roleSchema,
} from "./schemas.js";

export * from "./schemas.js";
export type { Database, Json } from "./database.generated.js";
export type Role = z.infer<typeof roleSchema>;
export type AccountStatus = z.infer<typeof accountStatusSchema>;
export type Row<Table extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][Table]["Row"];
export type CurrentAccount = {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: AccountStatus;
};
export type Profile = Omit<
  Row<"profiles">,
  | "experience"
  | "education"
  | "certification"
  | "linkedin_url"
  | "github_url"
  | "website_url"
> &
  Pick<
    z.infer<typeof profileSchema>,
    | "experience"
    | "education"
    | "certification"
    | "linkedin_url"
    | "github_url"
    | "website_url"
  >;
export type CreateBidInput = z.output<typeof bidCreateSchema>;
export type UpdateBidInput = z.output<typeof bidPatchSchema>;
export type BidCompanyHistory =
  Database["public"]["Functions"]["bid_company_history"]["Returns"][number];
export type BidResponse = Row<"bids"> & {
  profile_name?: string | null;
  owner_name?: string | null;
  status_type?: string | null;
};
export type User = Row<"users"> & { roles: Pick<Row<"roles">, "name"> | null };
export type Assignment = Row<"user_profiles"> & {
  users: Pick<Row<"users">, "name" | "email"> | null;
  profiles: Pick<Profile, "name"> | null;
};
export type PageQuery = {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
};
export type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};
export type ApiSuccess<Data> = { success: true; data: Data };
export type ApiPage<Data> = ApiSuccess<Data[]> & { pagination: Pagination };
export type ApiIssue = { path: string; message: string };
export type ApiFailure = {
  success: false;
  error: { code: string; message: string; details?: ApiIssue[] };
};

export * from "./resume-generator.js";

export { importResumeContent, sampleResumeJson } from "./resume-json.js";

export * from "./resume-layout.js";
