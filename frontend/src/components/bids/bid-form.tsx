"use client";

import { bidCreateSchema, bidPatchSchema } from "@job-bid/shared";
import type {
  BidResponse,
  CreateBidInput,
  Profile,
  Row,
  UpdateBidInput,
} from "@job-bid/shared";
import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { readable } from "@/components/common/actions";
import { RecordPicker } from "@/components/common/option-picker";
import { Button, DialogFrame, Field, Input } from "@/components/ui/primitives";

type Fields = {
  profile_id: string;
  status_id: string;
  company: string;
  role: string;
  job_description: string;
  job_url: string;
  resume: string;
};

export type BidFormSubmission =
  | { action: "create"; input: CreateBidInput }
  | { action: "update"; id: string; input: UpdateBidInput };

export type StatusChoice = Pick<Row<"bid_statuses">, "id" | "type">;
export function BidForm({
  bid,
  statuses,
  pending,
  failure,
  onClose,
  onSave,
}: {
  bid?: BidResponse;
  statuses: StatusChoice[];
  pending: boolean;
  failure?: string;
  onClose: () => void;
  onSave: (submission: BidFormSubmission) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const {
    register,
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<Fields>({
    defaultValues: {
      profile_id: bid?.profile_id ?? "",
      status_id: bid ? String(bid.status_id) : "",
      company: bid?.company ?? "",
      role: bid?.role ?? "",
      job_description: bid?.job_description ?? "",
      job_url: bid?.job_url ?? "",
      resume: "{}",
    },
  });
  const saving = pending || isSubmitting;

  async function submit(fields: Fields) {
    setError("");
    const profileAndStatus = {
      profile_id: fields.profile_id,
      status_id: fields.status_id ? Number(fields.status_id) : undefined,
    };
    const jobFields = {
      company: fields.company,
      role: fields.role,
      job_description: fields.job_description.trim()
        ? fields.job_description
        : null,
      job_url: fields.job_url,
    };
    if (bid) {
      // Send job fields only when changed, including clearing a previously stored URL.
      const changes = {
        ...profileAndStatus,
        ...(fields.company !== bid.company && { company: jobFields.company }),
        ...(fields.role !== bid.role && { role: jobFields.role }),
        ...(fields.job_description !== (bid.job_description ?? "") && {
          job_description: jobFields.job_description,
        }),
        ...(fields.job_url !== (bid.job_url ?? "") && {
          job_url: jobFields.job_url,
        }),
      };
      const result = bidPatchSchema.safeParse(changes);
      if (!result.success) {
        setError(result.error.issues[0].message);
        return;
      }
      await onSave({ action: "update", id: bid.id, input: result.data });
      return;
    }

    let resumeContent: unknown;
    try {
      resumeContent = JSON.parse(fields.resume);
    } catch {
      setError("Resume content must be valid JSON.");
      return;
    }
    const result = bidCreateSchema.safeParse({
      ...profileAndStatus,
      ...jobFields,
      resume_content: resumeContent,
    });
    if (!result.success) {
      const issue = result.error.issues[0];
      setError(
        issue.path[0] === "resume_content"
          ? "Resume content must be a JSON object."
          : issue.message,
      );
      return;
    }
    await onSave({ action: "create", input: result.data });
  }

  return (
    <DialogFrame
      open
      wide
      title={bid ? "Edit bid" : "Create bid"}
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault();
          if (submitting.current) return;
          submitting.current = true;
          try {
            await handleSubmit(submit)(event);
          } finally {
            submitting.current = false;
          }
        }}
        noValidate
      >
        <div className="form-grid">
          <Controller
            name="profile_id"
            control={control}
            render={({ field }) => (
              <RecordPicker<Profile>
                path="/profiles"
                label="Profile"
                value={field.value}
                onChange={field.onChange}
                display={(row) => row.name}
              />
            )}
          />
          <Field label="Status">
            <select className="ui-select" {...register("status_id")}>
              {!bid && <option value="">Default status</option>}
              {statuses.map((status) => (
                <option key={status.id} value={status.id}>
                  {readable(status.type)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Company">
            <Input required placeholder="Google" {...register("company")} />
          </Field>
          <Field label="Role">
            <Input
              required
              placeholder="Senior Software Engineer"
              {...register("role")}
            />
          </Field>
        </div>
        <Field label="Job URL (optional)">
          <Input
            type="url"
            placeholder="https://example.com/jobs/12345"
            {...register("job_url")}
          />
        </Field>
        <Field label="Job description (optional)">
          <textarea
            className="ui-textarea"
            rows={6}
            {...register("job_description")}
          />
        </Field>
        {!bid && (
          <Field label="Resume JSON">
            <textarea
              className="ui-textarea font-mono"
              rows={6}
              spellCheck={false}
              {...register("resume")}
            />
          </Field>
        )}
        {(error || failure) && (
          <p className="form-error" role="alert">
            {error || failure}
          </p>
        )}
        <div className="dialog-actions">
          <Button flavor="secondary" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save bid"}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}
