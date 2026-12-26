import { z } from "zod";

/** Every error the API can return. Clients switch on these, so never change what one means. */
export const errorCodeSchema = z.enum([
  "BAD_REQUEST",
  "VALIDATION_FAILED",
  "NOT_FOUND",
  "INTERNAL_ERROR",
]);

export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** The one shape every API error uses. */
export const errorResponseSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    /** Safe to show to users. */
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
    /** Finds the matching log line and error report. */
    requestId: z.string(),
  }),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
