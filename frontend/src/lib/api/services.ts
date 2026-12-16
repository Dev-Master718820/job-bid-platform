import type {
  BidResponse,
  BidCompanyHistory,
  CreateBidInput,
  Profile,
  Row,
  UpdateBidInput,
} from "@job-bid/shared";
import { api } from "./client";

export const profileService = {
  read: (id: string, signal?: AbortSignal) =>
    api.data<Profile>(`/profiles/${id}`, { signal }),
  remove: (id: string) =>
    api.data<void>(`/profiles/${id}`, { method: "DELETE" }),
  save: (input: unknown, id?: string) =>
    api.data<Profile>(id ? `/profiles/${id}` : "/profiles", {
      method: id ? "PATCH" : "POST",
      body: input,
    }),
};
export const bidService = {
  companyHistory: (
    profileId: string,
    company: string,
    page: number,
    signal?: AbortSignal,
  ) =>
    api.page<BidCompanyHistory>(
      "/bids/company-history",
      { profileId, company, page },
      signal,
    ),
  statuses: (signal?: AbortSignal) =>
    api.data<Pick<Row<"bid_statuses">, "id" | "type">[]>("/bid-statuses", {
      signal,
    }),
  changeStatus: (id: string, status_id: number) =>
    api.data<BidResponse>(`/bids/${id}/status`, {
      method: "PATCH",
      body: { status_id },
    }),
  remove: (id: string) => api.data<void>(`/bids/${id}`, { method: "DELETE" }),
  create: (input: CreateBidInput) =>
    api.data<BidResponse>("/bids", { method: "POST", body: input }),
  update: (id: string, input: UpdateBidInput) =>
    api.data<BidResponse>(`/bids/${id}`, { method: "PATCH", body: input }),
};
