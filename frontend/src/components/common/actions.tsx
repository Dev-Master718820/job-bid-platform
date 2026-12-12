"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Button, DialogFrame } from "@/components/ui/primitives";

export function RowActions({
  onEdit,
  onDelete,
  label,
}: {
  onEdit?: () => void;
  onDelete?: () => void;
  label: string;
}) {
  return (
    <div className="row-actions">
      {onEdit && (
        <Button
          flavor="ghost"
          className="icon-button"
          aria-label={`Edit ${label}`}
          title={`Edit ${label}`}
          onClick={(event) => {
            event.stopPropagation();
            onEdit();
          }}
        >
          <Pencil size={16} />
        </Button>
      )}
      {onDelete && (
        <Button
          flavor="ghost"
          className="icon-button row-delete"
          aria-label={`Delete ${label}`}
          title={`Delete ${label}`}
          onClick={(event) => {
            event.stopPropagation();
            onDelete();
          }}
        >
          <Trash2 size={16} />
        </Button>
      )}
    </div>
  );
}

export function ConfirmDelete({
  title,
  description,
  pending,
  error,
  onClose,
  onConfirm,
}: {
  title: string;
  description: string;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <DialogFrame
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={title}
      description={description}
    >
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <Button flavor="secondary" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button flavor="danger" onClick={onConfirm} disabled={pending}>
          {pending ? "Deleting…" : "Delete"}
        </Button>
      </div>
    </DialogFrame>
  );
}

export function readable(value: string | null | undefined) {
  return (
    value
      ?.replaceAll("_", " ")
      .replace(/^./, (letter) => letter.toUpperCase()) ?? "—"
  );
}

export function formatDate(value: string | null) {
  return value
    ? new Intl.DateTimeFormat(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(new Date(value))
    : "—";
}

export function dateTimeInput(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}
