"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { safeJobUrl } from "@job-bid/shared";
import type { Assignment, Row, User } from "@job-bid/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink, Plus } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { BidWorkspace } from "@/components/bids/bid-workspace";
import {
  ConfirmDelete,
  formatDate,
  readable,
  RowActions,
} from "@/components/common/actions";
import {
  DataTable,
  resetPageAfterDelete,
  useDataTable,
} from "@/components/common/data-table";
import { PageHeader, useAccount } from "@/components/layout/shell";
import { ProfileWorkspace } from "@/components/profiles/profile-workspace";
import { Button } from "@/components/ui/primitives";
import { api } from "@/lib/api/client";
import {
  AssignmentEditor,
  BidStatusEditor,
  BlacklistEditor,
  JobEditor,
  ResumeEditor,
  UserEditor,
} from "./forms";
import type { EditorProps, Save } from "./forms";

const ids = <T extends { id: string | number }>(row: T) => String(row.id);
const tabs = [
  ["users", "Users"],
  ["roles", "Roles"],
  ["profiles", "Profiles"],
  ["user-profiles", "User Profiles"],
  ["bids", "Bids"],
  ["bid-statuses", "Bid Statuses"],
  ["resumes", "Resumes"],
  ["jobs", "Jobs"],
  ["blacklist-companies", "Blacklist Companies"],
] as const;

export function AdminWorkspace() {
  const account = useAccount();
  if (account.role !== "admin") return null;
  return (
    <>
      <PageHeader title="Admin" />
      <Tabs.Root defaultValue="users">
        <Tabs.List className="tab-list" aria-label="Database resources">
          {tabs.map(([value, label]) => (
            <Tabs.Trigger className="tab-trigger" value={value} key={value}>
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value="users">
          <UsersPanel />
        </Tabs.Content>
        <Tabs.Content value="roles">
          <RolesPanel />
        </Tabs.Content>
        <Tabs.Content value="profiles">
          <ProfileWorkspace embedded />
        </Tabs.Content>
        <Tabs.Content value="user-profiles">
          <AssignmentsPanel />
        </Tabs.Content>
        <Tabs.Content value="bids">
          <BidWorkspace embedded />
        </Tabs.Content>
        <Tabs.Content value="bid-statuses">
          <StatusesPanel />
        </Tabs.Content>
        <Tabs.Content value="resumes">
          <ResumesPanel />
        </Tabs.Content>
        <Tabs.Content value="jobs">
          <JobsPanel />
        </Tabs.Content>
        <Tabs.Content value="blacklist-companies">
          <BlacklistPanel />
        </Tabs.Content>
      </Tabs.Root>
    </>
  );
}

type ResourceProps<T> = {
  resource: string;
  label: string;
  sortBy: string;
  columns: ColumnDef<T>[];
  getId: (row: T) => string;
  addLabel?: string;
  display: (row: T) => string;
  editor?: (props: EditorProps<T>) => ReactNode;
  searchable?: string;
  deletePath?: (row: T) => string;
  canEdit?: (row: T) => boolean;
  canDelete?: (row: T) => boolean;
  deleteDescription?: (row: T) => string;
  extraInvalidation?: readonly unknown[];
};

function ResourceTable<T>({
  resource,
  label,
  sortBy,
  columns,
  getId,
  addLabel,
  display,
  editor,
  searchable,
  deletePath,
  canEdit,
  canDelete,
  deleteDescription,
  extraInvalidation,
}: ResourceProps<T>) {
  const path = `/admin/${resource}`;
  const table = useDataTable<T>(path, [{ id: sortBy, desc: false }]);
  const client = useQueryClient();
  const [editing, setEditing] = useState<{ row?: T } | null>(null);
  const [deleting, setDeleting] = useState<T | null>(null);
  function refresh() {
    void client.invalidateQueries({ queryKey: ["list", path] });
    void client.invalidateQueries({ queryKey: ["options", path] });
    if (extraInvalidation)
      void client.invalidateQueries({ queryKey: extraInvalidation });
  }
  const save = useMutation({
    mutationFn: (change: Save) =>
      api.data(
        editing?.row
          ? `${path}/${getId(editing.row)}${change.suffix ?? ""}`
          : path,
        { method: editing?.row ? "PATCH" : "POST", body: change.body },
      ),
    onSuccess: () => {
      refresh();
      setEditing(null);
      toast.success(`${label} saved`);
    },
  });
  const remove = useMutation({
    mutationFn: (row: T) =>
      api.data<void>(deletePath ? deletePath(row) : `${path}/${getId(row)}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      resetPageAfterDelete(table);
      refresh();
      setDeleting(null);
      toast.success(`${label} removed`);
    },
  });
  const showActions = Boolean(canEdit || canDelete);
  const displayColumns: ColumnDef<T>[] = showActions
    ? [
        ...columns,
        {
          id: "actions",
          header: "Actions",
          enableSorting: false,
          cell: ({ row }) => (
            <RowActions
              label={display(row.original)}
              onEdit={
                canEdit?.(row.original)
                  ? () => {
                      save.reset();
                      setEditing({ row: row.original });
                    }
                  : undefined
              }
              onDelete={
                canDelete?.(row.original)
                  ? () => {
                      remove.reset();
                      setDeleting(row.original);
                    }
                  : undefined
              }
            />
          ),
        },
      ]
    : columns;
  return (
    <>
      {addLabel && (
        <div className="panel-actions">
          <Button
            onClick={() => {
              save.reset();
              setEditing({});
            }}
          >
            <Plus size={17} />
            {addLabel}
          </Button>
        </div>
      )}
      <DataTable
        columns={displayColumns}
        state={table}
        getId={getId}
        searchLabel={searchable ?? `Search ${resource.replaceAll("-", " ")}`}
      />
      {editing &&
        editor?.({
          row: editing.row,
          pending: save.isPending,
          error: save.error?.message,
          onClose: () => setEditing(null),
          onSave: (change) => save.mutate(change),
        })}
      {deleting && (
        <ConfirmDelete
          title={`Remove ${label.toLowerCase()}`}
          pending={remove.isPending}
          error={remove.error?.message}
          description={
            deleteDescription?.(deleting) ?? `Remove ${display(deleting)}?`
          }
          onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting)}
        />
      )}
    </>
  );
}

function UsersPanel() {
  const { id } = useAccount();
  return (
    <ResourceTable<User>
      resource="users"
      label="User"
      sortBy="name"
      getId={ids}
      display={(user) => user.name}
      addLabel="Create User"
      editor={(props) => <UserEditor {...props} self={id} />}
      canEdit={() => true}
      canDelete={() => true}
      deleteDescription={(user) =>
        `Delete ${user.email}? Accounts with bids must be deactivated to preserve history.`
      }
      columns={[
        {
          accessorKey: "name",
          header: "Name",
          cell: ({ row }) => <strong>{row.original.name}</strong>,
        },
        { accessorKey: "email", header: "Email address" },
        {
          id: "role",
          header: "Role",
          enableSorting: false,
          cell: ({ row }) => readable(row.original.roles?.name),
        },
        {
          accessorKey: "status",
          header: "Account status",
          cell: ({ row }) => (
            <span className={`badge status-${row.original.status}`}>
              {readable(row.original.status)}
            </span>
          ),
        },
        {
          accessorKey: "created_at",
          header: "Created",
          cell: ({ row }) => formatDate(row.original.created_at),
        },
      ]}
    />
  );
}
function RolesPanel() {
  return (
    <ResourceTable<Row<"roles">>
      resource="roles"
      label="Role"
      sortBy="name"
      getId={ids}
      display={(row) => row.name}
      columns={[
        {
          accessorKey: "name",
          header: "Role",
          cell: ({ row }) => readable(row.original.name),
        },
        { accessorKey: "id", header: "ID" },
      ]}
    />
  );
}

function AssignmentsPanel() {
  return (
    <ResourceTable<Assignment>
      resource="user-profiles"
      label="Assignment"
      sortBy="created_at"
      display={(row) =>
        `${row.users?.name ?? "User"}'s access to ${row.profiles?.name ?? "this profile"}`
      }
      getId={(row) => `${row.user_id}:${row.profile_id}`}
      addLabel="Assign Profile"
      canDelete={() => true}
      editor={(props) => <AssignmentEditor {...props} />}
      deletePath={(row) =>
        `/admin/user-profiles/${row.user_id}/${row.profile_id}`
      }
      columns={[
        {
          id: "user_id",
          header: "User",
          cell: ({ row }) => row.original.users?.name ?? "—",
        },
        {
          id: "email",
          header: "Email address",
          enableSorting: false,
          cell: ({ row }) => row.original.users?.email ?? "—",
        },
        {
          id: "profile_id",
          header: "Profile",
          cell: ({ row }) => row.original.profiles?.name ?? "—",
        },
        {
          accessorKey: "created_at",
          header: "Assigned",
          cell: ({ row }) => formatDate(row.original.created_at),
        },
      ]}
    />
  );
}

function StatusesPanel() {
  return (
    <ResourceTable<Row<"bid_statuses">>
      resource="bid-statuses"
      label="Status"
      sortBy="id"
      getId={ids}
      display={(row) => readable(row.type)}
      addLabel="Create Status"
      editor={(props) => <BidStatusEditor {...props} />}
      canEdit={(row) => row.type !== "draft"}
      canDelete={(row) => row.type !== "draft"}
      extraInvalidation={["status-options"]}
      columns={[
        {
          accessorKey: "type",
          header: "Status",
          cell: ({ row }) => (
            <span className="badge">{readable(row.original.type)}</span>
          ),
        },
        { accessorKey: "id", header: "ID" },
      ]}
    />
  );
}

function JobsPanel() {
  return (
    <ResourceTable<Row<"jobs">>
      resource="jobs"
      label="Job"
      sortBy="company"
      getId={ids}
      display={(row) => `${row.role} at ${row.company}`}
      addLabel="Create Job"
      editor={(props) => <JobEditor {...props} />}
      canEdit={() => true}
      canDelete={() => true}
      extraInvalidation={["options", "/jobs"]}
      columns={[
        { accessorKey: "company", header: "Company" },
        { accessorKey: "role", header: "Role" },
        {
          accessorKey: "url",
          header: "URL",
          enableSorting: false,
          cell: ({ row }) => {
            const url = safeJobUrl.safeParse(row.original.url);
            return url.success ? (
              <a
                href={url.data}
                rel="noopener noreferrer"
                target="_blank"
                className="data-link"
              >
                Open job <ExternalLink size={13} />
              </a>
            ) : (
              "—"
            );
          },
        },
        {
          accessorKey: "work_type",
          header: "Work type",
          enableSorting: false,
          cell: ({ row }) => readable(row.original.work_type),
        },
        {
          accessorKey: "employ_type",
          header: "Employment",
          enableSorting: false,
          cell: ({ row }) => readable(row.original.employ_type),
        },
        {
          accessorKey: "location",
          header: "Location",
          cell: ({ row }) => row.original.location ?? "—",
        },
        {
          accessorKey: "post_datetime",
          header: "Posted",
          cell: ({ row }) => formatDate(row.original.post_datetime),
        },
      ]}
    />
  );
}

function ResumesPanel() {
  return (
    <ResourceTable<Row<"resumes">>
      resource="resumes"
      label="Resume"
      sortBy="created_at"
      getId={ids}
      searchable="Search by resume ID"
      display={(row) => `resume ${row.id}`}
      editor={(props) => <ResumeEditor {...props} />}
      canEdit={() => true}
      columns={[
        { accessorKey: "id", header: "Resume ID" },
        {
          accessorKey: "content",
          header: "Content",
          enableSorting: false,
          cell: ({ row }) => (
            <pre className="code-preview">
              {JSON.stringify(row.original.content, null, 2)}
            </pre>
          ),
        },
        {
          accessorKey: "created_at",
          header: "Created",
          cell: ({ row }) => formatDate(row.original.created_at),
        },
        {
          accessorKey: "updated_at",
          header: "Updated",
          cell: ({ row }) => formatDate(row.original.updated_at),
        },
      ]}
    />
  );
}

function BlacklistPanel() {
  return (
    <ResourceTable<Row<"blacklist_companies">>
      resource="blacklist-companies"
      label="Company"
      sortBy="name"
      getId={ids}
      display={(row) => row.name}
      editor={(props) => <BlacklistEditor {...props} />}
      addLabel="Blacklist Company"
      canEdit={() => true}
      canDelete={() => true}
      columns={[
        {
          accessorKey: "name",
          header: "Company name",
          cell: ({ row }) => <strong>{row.original.name}</strong>,
        },
        {
          accessorKey: "created_at",
          header: "Added",
          cell: ({ row }) => formatDate(row.original.created_at),
        },
      ]}
    />
  );
}
