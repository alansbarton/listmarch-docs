import type { z } from "zod";

import type { ErrorCode } from "./error-response.js";

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  VALIDATION_FAILED: 400,
  NOT_FOUND: 404,
  INTERNAL_ERROR: 500,
};

type AppErrorOptions = {
  details?: Record<string, unknown>;
  /** Whether users may see the message and details. Defaults to true, except for server errors. */
  expose?: boolean;
  /** The original error, kept for logs and never sent to users. */
  cause?: unknown;
};

/** An error we expected and can explain. Anything else that is thrown is treated as a bug. */
export class AppError extends Error {
  override readonly name = "AppError";
  readonly code: ErrorCode;
  /** HTTP status code. */
  readonly status: number;
  readonly details: Record<string, unknown> | undefined;
  readonly expose: boolean;

  constructor(code: ErrorCode, message: string, options: AppErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = options.details;
    this.expose = options.expose ?? this.status < 500;
  }
}

/**
 * Turns a failed check of user input into an error the user can act on.
 *
 * It reports the first problem only, with the field's path so a form can show it in the right place.
 */
export function toValidationError(error: z.ZodError): AppError {
  const issue = error.issues[0];
  const field = issue?.path.map(String).join(".");

  return new AppError("VALIDATION_FAILED", issue?.message ?? "The information sent is not valid.", {
    ...(field ? { details: { field } } : {}),
    cause: error,
  });
}
