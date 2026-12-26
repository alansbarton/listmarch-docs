import { AppError, toValidationError, type ErrorResponse } from "@listmarch/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";

import { REQUEST_ID_HEADER } from "./request-id.js";

const GENERIC_MESSAGE = "Something went wrong on our side. Please try again.";

/** Sends any error in the shared shape. Bugs are logged in full, and users see a generic message. */
export function handleError(error: unknown, request: FastifyRequest, reply: FastifyReply): void {
  const { appError, status } = describeError(error);

  if (status >= 500) {
    request.log.error({ err: error }, "Request failed unexpectedly");
  } else {
    request.log.info({ code: appError.code, details: appError.details }, "Request rejected");
  }

  const body: ErrorResponse = {
    error: {
      code: appError.code,
      message: appError.expose ? appError.message : GENERIC_MESSAGE,
      ...(appError.expose && appError.details ? { details: appError.details } : {}),
      requestId: request.id,
    },
  };

  void reply.code(status).header(REQUEST_ID_HEADER, request.id).send(body);
}

function describeError(error: unknown): { appError: AppError; status: number } {
  if (error instanceof AppError) {
    return { appError: error, status: error.status };
  }

  const status = getFastifyClientErrorStatus(error);
  if (status !== undefined) {
    const message = "The request could not be understood.";
    return { appError: new AppError("BAD_REQUEST", message, { cause: error }), status };
  }

  return {
    appError: new AppError("INTERNAL_ERROR", GENERIC_MESSAGE, { cause: error }),
    status: 500,
  };
}

/**
 * Finds the status of a request Fastify itself refused, such as broken JSON or a body that is too large.
 *
 * Only Fastify's own errors count. Other libraries also set `statusCode`, and a 404 from a service we
 * call must not look like a 404 from us.
 */
function getFastifyClientErrorStatus(error: unknown): number | undefined {
  if (!(error instanceof Error) || !("code" in error) || !("statusCode" in error)) return undefined;

  const { code, statusCode } = error;
  const isFastifyError = typeof code === "string" && code.startsWith("FST_");
  const isClientError = typeof statusCode === "number" && statusCode >= 400 && statusCode < 500;

  return isFastifyError && isClientError ? statusCode : undefined;
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler(handleError);

  app.setNotFoundHandler(() => {
    throw new AppError("NOT_FOUND", "There is nothing at this address.");
  });

  // Checks requests against a route's Zod schemas. Only this creates a 400: a ZodError thrown anywhere
  // else means our own data is wrong, which is a bug.
  app.setValidatorCompiler<z.ZodType>(({ schema }) => (data) => {
    const result = schema.safeParse(data);
    return result.success ? { value: result.data } : { error: toValidationError(result.error) };
  });

  // Return the ID with successful responses too. Error responses set it themselves.
  app.addHook("onRequest", (request, reply, done) => {
    void reply.header(REQUEST_ID_HEADER, request.id);
    done();
  });
}
