"use client";

import type { Profile } from "@job-bid/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  ConfirmDelete,
  formatDate,
  readable,
  RowActions,
} from "@/components/common/actions";
import {
  DataTable,
  ErrorState,
  LoadingState,
  resetPageAfterDelete,
  useDataTable,
} from "@/components/common/data-table";
import { PageHeader, useAccount } from "@/components/layout/shell";
import { Button } from "@/components/ui/primitives";
import { profileService } from "@/lib/api/services";
import { ProfileForm } from "./profile-form";

export function ProfileWorkspace({ embedded = false }: { embedded?: boolean }) {
  const { role } = useAccount();
  const canWrite = role !== "bidder";
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ profile?: Profile } | null>(null);
  const [deleting, setDeleting] = useState<Profile | null>(null);
  const table = useDataTable<Profile>("/profiles", [
    { id: "name", desc: false },
  ]);
  const preview = useQuery({
    queryKey: ["profile", selected],
    queryFn: ({ signal }) => profileService.read(selected!, signal),
    enabled: selected !== null,
  });
  const save = useMutation({
    mutationFn: (body: unknown) =>
      profileService.save(body, editor?.profile?.id),
    onSuccess: (profile) => {
      queryClient.setQueryData(["profile", profile.id], profile);
      void queryClient.invalidateQueries({ queryKey: ["list", "/profiles"] });
      setSelected(profile.id);
      setEditor(null);
      toast.success(editor?.profile ? "Profile updated" : "Profile created");
    },
  });
  const remove = useMutation({
    mutationFn: profileService.remove,
    onSuccess: (_response, id) => {
      if (selected === id) setSelected(null);
      resetPageAfterDelete(table);
      void queryClient.invalidateQueries({ queryKey: ["list", "/profiles"] });
      queryClient.removeQueries({ queryKey: ["profile", id] });
      setDeleting(null);
      toast.success("Profile deleted");
    },
  });
  const columns: ColumnDef<Profile>[] = [
    {
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => <strong>{row.original.name}</strong>,
    },
    {
      accessorKey: "email_address",
      header: "Email address",
      cell: ({ row }) => row.original.email_address || "—",
    },
    {
      accessorKey: "phone_number",
      header: "Phone number",
      cell: ({ row }) => row.original.phone_number || "—",
    },
    {
      accessorKey: "address",
      header: "Address",
      cell: ({ row }) => row.original.address || "—",
    },
    {
      id: "skills",
      header: "Main skills",
      enableSorting: false,
      cell: ({ row }) => <Skills skills={row.original.main_skills} compact />,
    },
  ];
  if (canWrite)
    columns.push({
      id: "actions",
      header: "Actions",
      enableSorting: false,
      cell: ({ row }) => (
        <RowActions
          label={row.original.name}
          onEdit={() => {
            save.reset();
            setEditor({ profile: row.original });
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
    >
      <Plus size={17} /> Create Profile
    </Button>
  );
  return (
    <>
      {embedded ? (
        <div className="panel-actions">{add}</div>
      ) : (
        <PageHeader title="Profile">{add}</PageHeader>
      )}
      <div className="profile-layout">
        <DataTable
          state={table}
          columns={columns}
          getId={(row) => row.id}
          selected={selected}
          onSelect={(row) => setSelected(row.id)}
          searchLabel="Search profiles"
          empty="No profiles found."
        />
        <aside className="surface preview" aria-label="Profile details">
          <div className="preview-caption">
            <UserRound size={17} />
            <h2>Profile details</h2>
          </div>
          {selected === null ? (
            <p className="muted">Select a profile to view its details.</p>
          ) : preview.isPending ? (
            <LoadingState />
          ) : preview.isError ? (
            <ErrorState
              error={preview.error}
              retry={() => void preview.refetch()}
            />
          ) : preview.data ? (
            <ProfileDetails profile={preview.data} />
          ) : null}
        </aside>
      </div>
      {editor && (
        <ProfileForm
          profile={editor.profile}
          onClose={() => setEditor(null)}
          pending={save.isPending}
          error={save.error?.message}
          onSave={(body) => save.mutate(body)}
        />
      )}
      {deleting && (
        <ConfirmDelete
          title="Delete profile"
          description={`Delete ${deleting.name}? Profiles referenced by bids are retained.`}
          pending={remove.isPending}
          error={remove.error?.message}
          onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id)}
        />
      )}
    </>
  );
}

function Skills({ skills, compact }: { skills: string[]; compact?: boolean }) {
  if (!skills.length) return <span className="muted">—</span>;
  return (
    <div className={compact ? "skill-cluster table-tags" : "skill-cluster"}>
      {skills.slice(0, compact ? 3 : undefined).map((skill, index) => (
        <span className="skill" key={`${skill}-${index}`}>
          {skill}
        </span>
      ))}
      {compact && skills.length > 3 && (
        <span className="skill">+{skills.length - 3}</span>
      )}
    </div>
  );
}

function ProfileDetails({ profile }: { profile: Profile }) {
  return (
    <div className="preview-content">
      <p className="profile-name">{profile.name}</p>
      <dl>
        <div>
          <dt>Address</dt>
          <dd>{profile.address || "—"}</dd>
        </div>
        <div>
          <dt>Email address</dt>
          <dd>{profile.email_address || "—"}</dd>
        </div>
        <div>
          <dt>Phone number</dt>
          <dd>{profile.phone_number || "—"}</dd>
        </div>
      </dl>
      <div className="preview-group">
        <h3>Work experience</h3>
        {profile.experience.length === 0 && (
          <p className="muted">No work experience listed.</p>
        )}
        {profile.experience.map((entry, index) => (
          <div className="preview-entry" key={index}>
            <strong>
              {entry.position} · {entry.company}
            </strong>
            <p>
              {entry.from} – {entry.to ?? "Present"}
            </p>
            <p>
              {[
                entry.location,
                readable(entry.work_type),
                readable(entry.employment_type),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        ))}
      </div>
      <div className="preview-group">
        <h3>Education</h3>
        {profile.education.length === 0 && (
          <p className="muted">No education listed.</p>
        )}
        {profile.education.map((entry, index) => (
          <div className="preview-entry" key={index}>
            <strong>
              {entry.degree} · {entry.school}
            </strong>
            <p>
              {entry.field}
              {entry.location && ` · ${entry.location}`}
            </p>
            <p>
              {entry.from} – {entry.to ?? "Present"}
            </p>
          </div>
        ))}
      </div>
      <div className="preview-group">
        <h3>Certifications</h3>
        {profile.certification.length === 0 && (
          <p className="muted">No certifications listed.</p>
        )}
        {profile.certification.map((entry, index) => (
          <div className="preview-entry" key={index}>
            <strong>{entry.certification_name}</strong>
            <p>{formatDate(`${entry.issued_date}T12:00:00`)}</p>
          </div>
        ))}
      </div>
      <div className="preview-group">
        <h3>Main skills</h3>
        <Skills skills={profile.main_skills} />
      </div>
    </div>
  );
}
