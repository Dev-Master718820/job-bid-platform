import type { ApiIssue } from "@job-bid/shared";
import type { ErrorRequestHandler } from "express";
import { z } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: ApiIssue[],
  ) {
    super(message);
  }
}
export const notFound = (entity: string) =>
  new HttpError(404, "NOT_FOUND", `${entity} not found.`);
export const forbidden = (
  message = "You do not have permission for this operation.",
) => new HttpError(403, "FORBIDDEN", message);
export const conflict = (message: string) =>
  new HttpError(409, "CONFLICT", message);

type DbError = { code?: string; message?: string };
const knownConflicts = new Map([
  ["The job company is blacklisted", "The selected company is blacklisted."],
  [
    "The profile must be assigned to the bid owner",
    "The selected profile must be assigned to the bid owner.",
  ],
  [
    "At least one active administrator must remain",
    "At least one active administrator must remain.",
  ],
  [
    "A shared profile can only be deleted by an administrator after assignments are removed",
    "This profile is shared. An administrator can delete it after the assignments are removed.",
  ],
  [
    "The profile is referenced by historical bids",
    "This profile is referenced by historical bids.",
  ],
  [
    "Remove the profile assignments before deleting it",
    "Remove the profile assignments before deleting it.",
  ],
]);
export function databaseError(error: DbError): never {
  const known = error.message ? knownConflicts.get(error.message) : undefined;
  if (known) throw conflict(known);
  switch (error.code) {
    case "42501":
      throw forbidden();
    case "P0002":
    case "PGRST116":
      throw notFound("Record");
    case "23503":
      throw conflict(
        "This record has existing references or a selected record no longer exists.",
      );
    case "23505":
      throw conflict("A record with the same unique values already exists.");
    case "23502":
    case "23514":
    case "22P02":
    case "22007":
      throw new HttpError(
        422,
        "INVALID_RECORD",
        "The record violates a database requirement.",
      );
    default:
      throw new HttpError(
        500,
        "DATABASE_ERROR",
        "The database request could not be completed.",
      );
  }
}

export function value<T extends { data: unknown; error: DbError | null }>(
  result: T,
  entity = "Record",
): NonNullable<T["data"]> {
  if (result.error) databaseError(result.error);
  if (result.data == null) throw notFound(entity);
  return result.data as NonNullable<T["data"]>;
}

export function validate<T extends z.ZodType>(
  schema: T,
  input: unknown,
): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new HttpError(
    422,
    "VALIDATION_ERROR",
    "Invalid request data.",
    result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    })),
  );
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  let failure: HttpError;
  if (error instanceof HttpError) failure = error;
  else if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  ) {
    failure = new HttpError(
      400,
      "INVALID_JSON",
      "The request body is not valid JSON.",
    );
  } else if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.too.large"
  ) {
    failure = new HttpError(
      413,
      "BODY_TOO_LARGE",
      "The request body is too large.",
    );
  } else {
    request.log?.error(
      { errorType: error instanceof Error ? error.name : typeof error },
      "Request failed",
    );
    failure = new HttpError(
      500,
      "INTERNAL_ERROR",
      "The request could not be completed.",
    );
  }
  response.status(failure.status).json({
    success: false,
    error: {
      code: failure.code,
      message: failure.message,
      ...(failure.details && { details: failure.details }),
    },
  });
};
