"use client";

import {
  accountStatuses,
  assignmentSchema,
  blacklistSchema,
  bidStatusSchema,
  employmentTypes,
  jobSchema,
  resumePatchSchema,
  roles,
  userCreateSchema,
  userPatchSchema,
  userRoleSchema,
  userStatusSchema,
  workTypes,
} from "@job-bid/shared";
import type { Assignment, Profile, Row, User } from "@job-bid/shared";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { z } from "zod";
import { dateTimeInput, readable } from "@/components/common/actions";
import { RecordPicker } from "@/components/common/option-picker";
import { Button, DialogFrame, Field, Input } from "@/components/ui/primitives";

export type Save = { body: unknown; suffix?: string };
export type EditorProps<T> = {
  row?: T;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSave: (change: Save) => void;
};

function EditorForm({
  title,
  pending,
  error,
  onClose,
  onSubmit,
  children,
  wide,
}: {
  title: string;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (data: FormData) => void;
  children: ReactNode;
  wide?: boolean;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(new FormData(event.currentTarget));
  }
  return (
    <DialogFrame
      open
      title={title}
      wide={wide}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <form method="post" onSubmit={submit} className="form-stack" noValidate>
        {children}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Button flavor="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}

function useValidatedSave(onSave: (change: Save) => void) {
  const [validation, setValidation] = useState("");
  return {
    validation,
    submit(schema: z.ZodType, input: unknown, suffix?: string) {
      const result = schema.safeParse(input);
      if (!result.success) {
        setValidation(
          result.error.issues
            .map(
              (issue) =>
                `${issue.path.join(" ").replaceAll("_", " ")}${issue.path.length ? ": " : ""}${issue.message}`,
            )
            .join(" "),
        );
        return;
      }
      setValidation("");
      onSave({ body: result.data, suffix });
    },
  };
}

export function UserEditor({
  row,
  pending,
  error,
  onSave,
  onClose,
  self,
}: EditorProps<User> & { self: string }) {
  const [mode, setMode] = useState<"name" | "email" | "role" | "status">(
    "name",
  );
  const validation = useValidatedSave(onSave);
  return (
    <EditorForm
      title={row ? `Edit ${row.name}` : "Create user"}
      pending={pending}
      onClose={onClose}
      error={validation.validation || error}
      onSubmit={(data) => {
        if (!row) validation.submit(userCreateSchema, Object.fromEntries(data));
        else if (mode === "role")
          validation.submit(
            userRoleSchema,
            { role: data.get("role") },
            "/role",
          );
        else if (mode === "status")
          validation.submit(
            userStatusSchema,
            { status: data.get("status") },
            "/status",
          );
        else validation.submit(userPatchSchema, { [mode]: data.get(mode) });
      }}
    >
      {row && (
        <Field label="Edit field">
          <select
            className="ui-select"
            value={mode}
            onChange={(event) => setMode(event.target.value as typeof mode)}
          >
            <option value="name">Name</option>
            <option value="email">Email address</option>
            {row.id !== self && (
              <>
                <option value="role">Role</option>
                <option value="status">Account status</option>
              </>
            )}
          </select>
        </Field>
      )}
      {(!row || mode === "name") && (
        <Field label="Name">
          <Input name="name" defaultValue={row?.name} />
        </Field>
      )}
      {(!row || mode === "email") && (
        <Field label="Email address">
          <Input name="email" type="email" defaultValue={row?.email} />
        </Field>
      )}
      {!row && (
        <Field label="Temporary password">
          <Input name="password" type="password" autoComplete="new-password" />
        </Field>
      )}
      {row && mode === "role" && (
        <Field label="Role">
          <select
            className="ui-select"
            name="role"
            defaultValue={row.roles?.name}
          >
            {roles.map((role) => (
              <option value={role} key={role}>
                {readable(role)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {row && mode === "status" && (
        <Field label="Account status">
          <select className="ui-select" name="status" defaultValue={row.status}>
            {accountStatuses.map((status) => (
              <option value={status} key={status}>
                {readable(status)}
              </option>
            ))}
          </select>
        </Field>
      )}
    </EditorForm>
  );
}

export function AssignmentEditor({
  pending,
  error,
  onSave,
  onClose,
}: EditorProps<Assignment>) {
  const [user, setUser] = useState("");
  const [profile, setProfile] = useState("");
  const validation = useValidatedSave(onSave);
  return (
    <EditorForm
      title="Assign profile"
      pending={pending}
      onClose={onClose}
      error={validation.validation || error}
      onSubmit={() =>
        validation.submit(assignmentSchema, {
          profile_id: profile,
          user_id: user,
        })
      }
    >
      <RecordPicker<User>
        path="/admin/users"
        label="User"
        value={user}
        onChange={setUser}
        display={(row) => `${row.name} · ${row.email}`}
      />
      <RecordPicker<Profile>
        path="/profiles"
        label="Profile"
        value={profile}
        onChange={setProfile}
        display={(row) => row.name}
      />
    </EditorForm>
  );
}

export function JobEditor({
  row,
  pending,
  error,
  onSave,
  onClose,
}: EditorProps<Row<"jobs">>) {
  const validation = useValidatedSave(onSave);
  return (
    <EditorForm
      title={row ? "Edit job" : "Create job"}
      wide
      pending={pending}
      onClose={onClose}
      error={validation.validation || error}
      onSubmit={(data) => {
        const text = (name: string) => String(data.get(name) ?? "").trim();
        const date = text("post_datetime");
        validation.submit(jobSchema, {
          company: text("company"),
          role: text("role"),
          url: text("url"),
          job_description: text("job_description") || null,
          work_type: text("work_type") || null,
          employ_type: text("employ_type") || null,
          location: text("location") || null,
          post_datetime:
            date && !Number.isNaN(Date.parse(date))
              ? new Date(date).toISOString()
              : date || null,
        });
      }}
    >
      <div className="form-grid">
        <Field label="Company">
          <Input name="company" defaultValue={row?.company} />
        </Field>
        <Field label="Role">
          <Input name="role" defaultValue={row?.role} />
        </Field>
        <div className="form-span">
          <Field label="URL">
            <Input name="url" type="url" defaultValue={row?.url} />
          </Field>
        </div>
        <div className="form-span">
          <Field label="Job description">
            <textarea
              name="job_description"
              className="ui-textarea"
              defaultValue={row?.job_description ?? ""}
            />
          </Field>
        </div>
        <Field label="Work type">
          <select
            name="work_type"
            className="ui-select"
            defaultValue={row?.work_type ?? ""}
          >
            <option value="">Unspecified</option>
            {workTypes.map((type) => (
              <option key={type} value={type}>
                {readable(type)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Employment type">
          <select
            name="employ_type"
            className="ui-select"
            defaultValue={row?.employ_type ?? ""}
          >
            <option value="">Unspecified</option>
            {employmentTypes.map((type) => (
              <option key={type} value={type}>
                {readable(type)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Location">
          <Input name="location" defaultValue={row?.location ?? ""} />
        </Field>
        <Field label="Post date">
          <Input
            name="post_datetime"
            type="datetime-local"
            defaultValue={
              row?.post_datetime ? dateTimeInput(row.post_datetime) : ""
            }
          />
        </Field>
      </div>
    </EditorForm>
  );
}

export function BidStatusEditor({
  row,
  pending,
  error,
  onSave,
  onClose,
}: EditorProps<Row<"bid_statuses">>) {
  const validation = useValidatedSave(onSave);
  return (
    <EditorForm
      title={row ? "Edit bid status" : "Create bid status"}
      pending={pending}
      onClose={onClose}
      error={validation.validation || error}
      onSubmit={(data) =>
        validation.submit(bidStatusSchema, { type: data.get("type") })
      }
    >
      <Field label="Status type">
        <Input
          name="type"
          defaultValue={row?.type}
          placeholder="reference_check"
        />
      </Field>
    </EditorForm>
  );
}

export function BlacklistEditor({
  row,
  pending,
  error,
  onSave,
  onClose,
}: EditorProps<Row<"blacklist_companies">>) {
  const validation = useValidatedSave(onSave);
  return (
    <EditorForm
      title={row ? "Edit blacklisted company" : "Blacklist a company"}
      pending={pending}
      onClose={onClose}
      error={validation.validation || error}
      onSubmit={(data) =>
        validation.submit(blacklistSchema, { name: data.get("name") })
      }
    >
      <Field label="Company name">
        <Input name="name" defaultValue={row?.name} />
      </Field>
    </EditorForm>
  );
}

export function ResumeEditor({
  row,
  pending,
  error,
  onSave,
  onClose,
}: EditorProps<Row<"resumes">>) {
  const validation = useValidatedSave(onSave);
  const [jsonError, setJsonError] = useState("");
  return (
    <EditorForm
      title="Edit resume"
      wide
      pending={pending}
      onClose={onClose}
      error={jsonError || validation.validation || error}
      onSubmit={(data) => {
        try {
          const content: unknown = JSON.parse(String(data.get("content")));
          setJsonError("");
          validation.submit(resumePatchSchema, { content });
        } catch {
          setJsonError("Enter a valid JSON object.");
        }
      }}
    >
      <Field label="Resume JSON">
        <textarea
          className="ui-textarea font-mono"
          name="content"
          rows={12}
          spellCheck={false}
          defaultValue={JSON.stringify(row?.content ?? {}, null, 2)}
        />
      </Field>
    </EditorForm>
  );
}
