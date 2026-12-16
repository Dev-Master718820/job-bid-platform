import type { Pagination } from "@job-bid/shared";
import { value } from "../utils/http.js";

export type ListQuery = {
  page: number;
  limit: number;
  search?: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
};
export type Page<T> = { rows: T[]; pagination: Pagination };

export function searchFilter(search: string, columns: readonly string[]) {
  const escaped = search
    .replaceAll("\\", "\\\\")
    .replaceAll("%", "\\%")
    .replaceAll("_", "\\_")
    .replaceAll("*", "\\*")
    .replaceAll('"', '\\"');
  return columns.map((column) => `${column}.ilike."%${escaped}%"`).join(",");
}

export function range(query: Pick<ListQuery, "page" | "limit">) {
  const start = (query.page - 1) * query.limit;
  return [start, start + query.limit - 1] as const;
}

export function page<T>(
  result: {
    data: T[] | null;
    error: { code?: string; message?: string } | null;
    count: number | null;
  },
  query: Pick<ListQuery, "page" | "limit">,
): Page<T> {
  const rows = value(result);
  const total = result.count ?? rows.length;
  return {
    rows,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}
