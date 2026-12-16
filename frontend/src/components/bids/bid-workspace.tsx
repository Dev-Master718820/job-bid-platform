"use client";

import { safeJobUrl } from "@job-bid/shared";
import type { ApiPage, BidResponse, Profile, Row } from "@job-bid/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Copy, ExternalLink, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  ConfirmDelete,
  readable,
  RowActions,
} from "@/components/common/actions";
import {
  DataTable,
  resetPageAfterDelete,
  useDataTable,
} from "@/components/common/data-table";
import { RecordPicker } from "@/components/common/option-picker";
import { PageHeader, useAccount } from "@/components/layout/shell";
import { Button, DialogFrame, Input } from "@/components/ui/primitives";
import { api } from "@/lib/api/client";
import { bidService } from "@/lib/api/services";
import { BidForm } from "./bid-form";
import type { BidFormSubmission, StatusChoice } from "./bid-form";
import { TimezoneSelector } from "./timezone-selector";
import { useTimezonePreference } from "@/hooks/use-timezone-preference";
import { bidDateBounds, formatBidDatetime } from "@/lib/bid-timezone";

export function BidWorkspace({ embedded = false }: { embedded?: boolean }) {
  const { role, id } = useAccount();
  const { timezone, setTimezone } = useTimezonePreference(id);
  const canWrite = role !== "bidder";
  const queryClient = useQueryClient();
  const [profile, setProfile] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [editor, setEditor] = useState<{ bid?: BidResponse } | null>(null);
  const [descriptionBid, setDescriptionBid] = useState<BidResponse | null>(
    null,
  );
  const [resumeBid, setResumeBid] = useState<BidResponse | null>(null);
  const [deleting, setDeleting] = useState<BidResponse | null>(null);
  const table = useDataTable<BidResponse>(
    "/bids",
    [{ id: "datetime", desc: true }],
    {
      profileId: profile || undefined,
      statusId: status || undefined,
      ...bidDateBounds(from, to, timezone),
    },
  );
  const statuses = useQuery({
    queryKey: ["status-options"],
    queryFn: ({ signal }) => bidService.statuses(signal),
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["list", "/bids"] });
  const save = useMutation({
    mutationFn: (submission: BidFormSubmission) =>
      submission.action === "create"
        ? bidService.create(submission.input)
        : bidService.update(submission.id, submission.input),
    onSuccess: () => {
      toast.success(editor?.bid ? "Bid updated" : "Bid created");
      void refresh();
      setEditor(null);
    },
  });
  const remove = useMutation({
    mutationFn: bidService.remove,
    onSuccess: () => {
      resetPageAfterDelete(table);
      toast.success("Bid deleted");
      void refresh();
      setDeleting(null);
    },
  });

  const columns: ColumnDef<BidResponse>[] = [
    {
      accessorKey: "datetime",
      header: "Bid date",
      cell: ({ row }) => formatBidDatetime(row.original.datetime, timezone),
    },
    {
      id: "profile_name",
      header: "Profile name",
      enableSorting: false,
      cell: ({ row }) => row.original.profile_name || "—",
    },
    {
      id: "owner_name",
      header: "User name",
      enableSorting: false,
      cell: ({ row }) => row.original.owner_name || "—",
    },
    {
      accessorKey: "company",
      header: "Company",
      cell: ({ row }) => <strong>{row.original.company}</strong>,
    },
    { accessorKey: "role", header: "Role" },
    {
      accessorKey: "job_url",
      header: "Job URL",
      cell: ({ row }) => {
        const parsed = safeJobUrl.safeParse(row.original.job_url);
        return parsed.success ? (
          <a
            className="data-link"
            href={parsed.data}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open job <ExternalLink size={13} />
          </a>
        ) : (
          <span className="muted">—</span>
        );
      },
    },
    {
      id: "job_description",
      header: "Description",
      enableSorting: false,
      cell: ({ row }) =>
        row.original.job_description?.trim() ? (
          <Button
            flavor="secondary"
            onClick={() => setDescriptionBid(row.original)}
          >
            View description
          </Button>
        ) : (
          "—"
        ),
    },
    {
      id: "resume_json",
      header: "Resume",
      enableSorting: false,
      cell: ({ row }) => (
        <Button flavor="secondary" onClick={() => setResumeBid(row.original)}>
          View JSON
        </Button>
      ),
    },
    {
      accessorKey: "status_id",
      header: "Status",
      cell: ({ row }) =>
        canWrite && statuses.data ? (
          <StatusCombobox bid={row.original} statuses={statuses.data} />
        ) : (
          <span className="badge">{readable(row.original.status_type)}</span>
        ),
    },
  ];
  if (canWrite)
    columns.push({
      id: "actions",
      header: "Actions",
      enableSorting: false,
      cell: ({ row }) => (
        <RowActions
          label={`${row.original.company} bid`}
          onEdit={() => {
            save.reset();
            setEditor({ bid: row.original });
          }}
          onDelete={() => {
            remove.reset();
            setDeleting(row.original);
          }}
        />
      ),
    });

  const add = canWrite && (
    <Button
      onClick={() => {
        save.reset();
        setEditor({});
      }}
      disabled={statuses.isPending || statuses.isError}
    >
      <Plus size={17} /> Create Bid
    </Button>
  );
  return (
    <>
      {embedded ? (
        <div className="panel-actions">{add}</div>
      ) : (
        <PageHeader title="Job Tracker">{add}</PageHeader>
      )}
      {statuses.isError && (
        <div className="form-error" role="alert">
          Bid statuses could not be loaded.{" "}
          <Button flavor="secondary" onClick={() => void statuses.refetch()}>
            Try again
          </Button>
        </div>
      )}
      <DataTable
        state={table}
        columns={columns}
        getId={(bid) => bid.id}
        searchLabel="Search bids"
        empty="No bids found."
        controls={
          <div className="bid-filters">
            <RecordPicker<Profile>
              path="/profiles"
              label="Profile"
              optional
              value={profile}
              onChange={(value) => {
                setProfile(value);
                table.setPage(1);
              }}
              display={(item) => item.name}
            />
            <label className="filter-label">
              Status
              <select
                className="ui-select"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  table.setPage(1);
                }}
              >
                <option value="">All statuses</option>
                {statuses.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {readable(item.type)}
                  </option>
                ))}
              </select>
            </label>
            <label className="filter-label">
              From
              <Input
                type="date"
                value={from}
                max={to || undefined}
                onChange={(event) => {
                  setFrom(event.target.value);
                  table.setPage(1);
                }}
              />
            </label>
            <label className="filter-label">
              To
              <Input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => {
                  setTo(event.target.value);
                  table.setPage(1);
                }}
              />
            </label>
            <TimezoneSelector
              key={id}
              timezone={timezone}
              onChange={setTimezone}
            />
          </div>
        }
      />
      {resumeBid && (
        <BidResumeDialog bid={resumeBid} close={() => setResumeBid(null)} />
      )}
      {descriptionBid && (
        <DialogFrame
          open
          wide
          title={`${descriptionBid.role} at ${descriptionBid.company}`}
          onOpenChange={(open) => {
            if (!open) setDescriptionBid(null);
          }}
        >
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {descriptionBid.job_description}
          </p>
        </DialogFrame>
      )}
      {editor && (
        <BidForm
          bid={editor.bid}
          statuses={statuses.data ?? []}
          pending={save.isPending}
          failure={save.error?.message}
          onSave={(input) =>
            save.mutateAsync(input).then(
              () => undefined,
              () => undefined,
            )
          }
          onClose={() => setEditor(null)}
        />
      )}
      {deleting && (
        <ConfirmDelete
          title="Delete bid"
          description={`Delete the bid for ${deleting.role} at ${deleting.company} and its resume?`}
          pending={remove.isPending}
          error={remove.error?.message}
          onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id)}
        />
      )}
    </>
  );
}

function BidResumeDialog({
  bid,
  close,
}: {
  bid: BidResponse;
  close: () => void;
}) {
  const resume = useQuery({
    queryKey: ["bid-resume", bid.resume_id],
    queryFn: ({ signal }) =>
      api.data<Row<"resumes">>(`/resumes/${bid.resume_id}`, { signal }),
  });
  const content = resume.data?.content;
  const json =
    content &&
    typeof content === "object" &&
    "resume" in content &&
    "formatting" in content
      ? content.resume
      : content;
  const jsonText = JSON.stringify(json, null, 2);

  async function copyJson() {
    if (jsonText === undefined) return;
    try {
      await navigator.clipboard.writeText(jsonText);
      toast.success("Resume JSON copied.");
    } catch {
      toast.error(
        "Clipboard access is unavailable. Select the JSON and copy it manually.",
      );
    }
  }

  return (
    <DialogFrame
      open
      wide
      title="Resume JSON"
      description={`${bid.role} at ${bid.company}`}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      {resume.isPending && <p role="status">Loading resume…</p>}
      {resume.isError && (
        <p className="form-error" role="alert">
          {resume.error.message}
        </p>
      )}
      {resume.isSuccess && jsonText !== undefined && (
        <>
          <div className="panel-actions">
            <Button flavor="secondary" onClick={copyJson}>
              <Copy size={14} /> Copy JSON
            </Button>
          </div>
          <pre
            style={{
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              margin: 0,
            }}
          >
            {jsonText}
          </pre>
        </>
      )}
    </DialogFrame>
  );
}

function StatusCombobox({
  bid,
  statuses,
}: {
  bid: BidResponse;
  statuses: StatusChoice[];
}) {
  const client = useQueryClient();
  const update = useMutation({
    mutationFn: (next: number) => bidService.changeStatus(bid.id, next),
    onSuccess: (updated) => {
      client.setQueriesData<ApiPage<BidResponse>>(
        { queryKey: ["list", "/bids"] },
        (page) =>
          page && {
            ...page,
            data: page.data.map((item) =>
              item.id === updated.id ? updated : item,
            ),
          },
      );
      void client.invalidateQueries({ queryKey: ["list", "/bids"] });
      toast.success("Status updated");
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <select
      className="ui-select status-select"
      aria-label={`Status for ${bid.company} bid`}
      value={update.isPending ? update.variables : bid.status_id}
      disabled={update.isPending}
      onChange={(event) => update.mutate(Number(event.target.value))}
    >
      {statuses.map((item) => (
        <option value={item.id} key={item.id}>
          {readable(item.type)}
        </option>
      ))}
    </select>
  );
}
