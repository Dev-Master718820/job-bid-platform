"use client";

import { bidCreateSchema, bidPatchSchema } from "@job-bid/shared";
import type { Bid, Profile, Row, User } from "@job-bid/shared";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { dateTimeInput, readable } from "@/components/common/actions";
import { RecordPicker } from "@/components/common/option-picker";
import { Button, DialogFrame, Field, Input } from "@/components/ui/primitives";

type Fields = {
  profile_id: string;
  job_id: string;
  datetime: string;
  status_id: string;
  resume: string;
  user_id: string;
};
export type StatusChoice = Pick<Row<"bid_statuses">, "id" | "type">;
export function BidForm({
  bid,
  statuses,
  admin,
  pending,
  failure,
  onClose,
  onSave,
}: {
  bid?: Bid;
  statuses: StatusChoice[];
  admin: boolean;
  pending: boolean;
  failure?: string;
  onClose: () => void;
  onSave: (input: unknown) => void;
}) {
  const form = useForm<Fields>({
    defaultValues: {
      profile_id: bid?.profile_id ?? "",
      job_id: bid?.job_id ?? "",
      datetime: dateTimeInput(bid?.datetime ?? new Date().toISOString()),
      status_id: bid ? String(bid.status_id) : "",
      resume: "{}",
      user_id: bid?.user_id ?? "",
    },
  });
  const [error, setError] = useState("");
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = form;

  function submit(fields: Fields) {
    setError("");
    let content: unknown;
    if (!bid) {
      try {
        content = JSON.parse(fields.resume);
      } catch {
        setError("Resume content must be valid JSON.");
        return;
      }
    }
    const date = new Date(fields.datetime);
    if (!fields.datetime || Number.isNaN(date.getTime())) {
      form.setError("datetime", { message: "Choose a valid date and time." });
      return;
    }
    const values = {
      profile_id: fields.profile_id,
      datetime: date.toISOString(),
      status_id: fields.status_id ? Number(fields.status_id) : undefined,
      user_id: admin && fields.user_id ? fields.user_id : undefined,
    };
    const result = bid
      ? bidPatchSchema.safeParse(values)
      : bidCreateSchema.safeParse({
          ...values,
          job_id: fields.job_id,
          resume_content: content,
        });
    if (!result.success) {
      setError(
        result.error.issues
          .map(
            ({ path, message }) =>
              `${path.join(".").replaceAll("_", " ")}: ${message}`,
          )
          .join(" "),
      );
      return;
    }
    onSave(result.data);
  }

  return (
    <DialogFrame
      open
      wide
      title={bid ? "Edit bid" : "Create bid"}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <form className="form-stack" onSubmit={handleSubmit(submit)} noValidate>
        {bid && (
          <p className="muted">
            {bid.company} · {bid.role}
          </p>
        )}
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
          {!bid && (
            <Controller
              name="job_id"
              control={control}
              render={({ field }) => (
                <RecordPicker<Row<"jobs">>
                  path="/jobs"
                  label="Job"
                  value={field.value}
                  onChange={field.onChange}
                  display={(row) => `${row.company} · ${row.role}`}
                />
              )}
            />
          )}
          {admin && (
            <Controller
              name="user_id"
              control={control}
              render={({ field }) => (
                <RecordPicker<User>
                  path="/admin/users"
                  label="Bid owner"
                  value={field.value}
                  onChange={field.onChange}
                  display={(row) => `${row.name} · ${row.email}`}
                  optional={!bid}
                />
              )}
            />
          )}
          <Field label="Bid date" error={errors.datetime?.message}>
            <Input type="datetime-local" {...register("datetime")} />
          </Field>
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
        </div>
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
          <Button flavor="secondary" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save bid"}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}
