import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";

export const REQUEST_ID_HEADER = "x-request-id";

const SAFE_ID = /^[\w-]{1,64}$/;

/**
 * Uses the caller's request ID, so one ID follows a request from the browser to the logs.
 *
 * The header can contain anything, so an ID that is too long or has unusual characters is replaced.
 */
export function createRequestId(request: Pick<IncomingMessage, "headers">): string {
  const id = request.headers[REQUEST_ID_HEADER];

  return typeof id === "string" && SAFE_ID.test(id) ? id : `req_${randomUUID()}`;
}
