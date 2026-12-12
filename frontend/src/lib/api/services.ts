import type { Bid, Profile, Row } from "@job-bid/shared";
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
  statuses: (signal?: AbortSignal) =>
    api.data<Pick<Row<"bid_statuses">, "id" | "type">[]>("/bid-statuses", {
      signal,
    }),
  changeStatus: (id: string, status_id: number) =>
    api.data<Bid>(`/bids/${id}/status`, {
      method: "PATCH",
      body: { status_id },
    }),
  remove: (id: string) => api.data<void>(`/bids/${id}`, { method: "DELETE" }),
  save: (input: unknown, id?: string) =>
    api.data<Bid>(id ? `/bids/${id}` : "/bids", {
      method: id ? "PATCH" : "POST",
      body: input,
    }),
};
