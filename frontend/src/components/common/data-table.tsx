"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Inbox,
  LoaderCircle,
  Search,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { ApiPage } from "@job-bid/shared";
import { Button, cn, Input } from "@/components/ui/primitives";
import { api } from "@/lib/api/client";

type Filters = Record<string, string | number | undefined>;
export function useDataTable<T>(
  path: string,
  defaultSort: SortingState,
  filters: Filters = {},
  limit = 15,
) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [sorting, setSorting] = useState(defaultSort);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 220);
    return () => window.clearTimeout(timer);
  }, [search]);
  const sort = sorting[0] ?? defaultSort[0];
  const query = {
    ...filters,
    page,
    limit,
    search: debouncedSearch || undefined,
    sortBy: sort?.id,
    sortOrder: sort ? (sort.desc ? "desc" : "asc") : undefined,
  };
  const result = useQuery({
    queryKey: ["list", path, query],
    queryFn: ({ signal }) => api.page<T>(path, query, signal),
    placeholderData: keepPreviousData,
  });
  return {
    ...result,
    page,
    setPage,
    search,
    sorting,
    changeSearch(value: string) {
      setSearch(value);
      setPage(1);
    },
    changeSorting(
      next: SortingState | ((value: SortingState) => SortingState),
    ) {
      setSorting(next);
      setPage(1);
    },
  };
}

export type TableState<T> = ReturnType<typeof useDataTable<T>>;
export function DataTable<T>({
  columns,
  state,
  getId,
  onSelect,
  selected,
  empty = "No records found.",
  searchLabel = "Search",
  controls,
  heading,
}: {
  columns: ColumnDef<T>[];
  state: TableState<T>;
  getId: (row: T) => string;
  onSelect?: (row: T) => void;
  selected?: string | null;
  empty?: string;
  searchLabel?: string;
  controls?: ReactNode;
  heading?: string;
}) {
  // eslint-disable-next-line react-hooks/incompatible-library -- The table model is rendered without compiler memoization.
  const table = useReactTable({
    columns,
    data: state.data?.data ?? [],
    getCoreRowModel: getCoreRowModel(),
    getRowId: getId,
    manualSorting: true,
    enableSortingRemoval: false,
    state: { sorting: state.sorting },
    onSortingChange: state.changeSorting,
  });
  const pagination = (state.data as ApiPage<T> | undefined)?.pagination;
  const pages = Math.max(1, pagination?.totalPages ?? 1);
  return (
    <section
      className="surface table-surface"
      aria-label={heading ?? "Results"}
    >
      <div className="table-toolbar">
        {heading && <h2>{heading}</h2>}
        <label className="search-box">
          <Search size={17} aria-hidden="true" />
          <Input
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={state.search}
            onChange={(event) => state.changeSearch(event.target.value)}
            type="search"
          />
        </label>
        {controls}
      </div>
      <div className="table-scroll" aria-busy={state.isFetching}>
        <table className="data-table">
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const sort = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={
                        sort === "asc"
                          ? "ascending"
                          : sort === "desc"
                            ? "descending"
                            : undefined
                      }
                    >
                      {header.column.getCanSort() ? (
                        <button
                          type="button"
                          className="header-sort"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                          {sort === "asc" ? (
                            <ArrowUp size={13} />
                          ) : sort === "desc" ? (
                            <ArrowDown size={13} />
                          ) : (
                            <ArrowDownUp size={13} />
                          )}
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {state.isPending ||
            state.isError ||
            !table.getRowModel().rows.length ? (
              <tr>
                <td colSpan={columns.length}>
                  {state.isPending ? (
                    <LoadingState />
                  ) : state.isError ? (
                    <ErrorState
                      error={state.error}
                      retry={() => void state.refetch()}
                    />
                  ) : (
                    <div className="table-state">
                      <Inbox size={25} />
                      <p>{empty}</p>
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  className={cn(
                    onSelect && "selectable-row",
                    selected === row.id && "selected-row",
                  )}
                  tabIndex={onSelect ? 0 : undefined}
                  aria-selected={onSelect ? selected === row.id : undefined}
                  onClick={onSelect ? () => onSelect(row.original) : undefined}
                  onKeyDown={
                    onSelect
                      ? (event) => {
                          if (
                            event.target === event.currentTarget &&
                            (event.key === "Enter" || event.key === " ")
                          ) {
                            event.preventDefault();
                            onSelect(row.original);
                          }
                        }
                      : undefined
                  }
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        <span>
          {pagination
            ? `${pagination.total} ${pagination.total === 1 ? "result" : "results"}`
            : "Results"}
        </span>
        <div className="pagination">
          <Button
            flavor="secondary"
            className="icon-button"
            aria-label="Previous page"
            disabled={state.page <= 1}
            onClick={() => state.setPage(state.page - 1)}
          >
            <ChevronLeft size={16} />
          </Button>
          <span>
            Page {state.page} of {pages}
          </span>
          <Button
            flavor="secondary"
            className="icon-button"
            aria-label="Next page"
            disabled={state.page >= pages}
            onClick={() => state.setPage(state.page + 1)}
          >
            <ChevronRight size={16} />
          </Button>
        </div>
      </div>
    </section>
  );
}

export function LoadingState() {
  return (
    <div className="table-state" role="status">
      <LoaderCircle size={21} className="animate-spin" />
      <p>Loading…</p>
    </div>
  );
}

export function ErrorState({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  return (
    <div className="table-state" role="alert">
      <TriangleAlert size={23} />
      <p>
        {error instanceof Error ? error.message : "Could not load the data."}
      </p>
      {retry && (
        <Button flavor="secondary" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function resetPageAfterDelete<T>(state: TableState<T>) {
  if (state.page > 1 && state.data?.data.length === 1)
    state.setPage(state.page - 1);
}
