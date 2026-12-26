import { AppError, errorResponseSchema } from "@listmarch/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { buildApp } from "../app.js";

const bodySchema = z.object({ pointsLimit: z.number().min(100, "Must be at least 100.") });

describe("error handling", () => {
  let app: FastifyInstance;

  beforeEach(() => {
    app = buildApp({ LOG_LEVEL: "silent" });

    app.get("/bug", () => {
      throw new Error("secret database address");
    });
    app.get("/own-data-invalid", () => bodySchema.parse({}));
    app.get("/library-404", () => {
      throw Object.assign(new Error("upstream"), { statusCode: 404, code: "UPSTREAM" });
    });
    app.get("/throws-text", () => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- a library could do this
      throw "just text";
    });
    app.get("/hidden", () => {
      throw new AppError("NOT_FOUND", "secret", { expose: false, details: { secret: true } });
    });
    app.post("/validated", { schema: { body: bodySchema } }, (request) => request.body);
  });

  afterEach(async () => {
    await app.close();
  });

  it.each(["/bug", "/own-data-invalid", "/library-404", "/throws-text"])(
    "hides the cause of an unexpected error (%s)",
    async (url) => {
      const response = await app.inject(url);
      const { error } = errorResponseSchema.parse(response.json());

      expect(response.statusCode).toBe(500);
      expect(error.code).toBe("INTERNAL_ERROR");
      expect(error.message).toBe("Something went wrong on our side. Please try again.");
      expect(error.details).toBeUndefined();
    },
  );

  it("does not show the message or details of an error marked as hidden", async () => {
    const response = await app.inject("/hidden");

    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain("secret");
  });

  it("uses the same shape for an unknown address", async () => {
    const response = await app.inject("/nope");

    expect(response.statusCode).toBe(404);
    expect(errorResponseSchema.parse(response.json()).error.code).toBe("NOT_FOUND");
  });

  it("explains which field is invalid", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/validated",
      payload: { pointsLimit: 5 },
    });

    expect(response.statusCode).toBe(400);
    expect(errorResponseSchema.parse(response.json()).error).toMatchObject({
      code: "VALIDATION_FAILED",
      message: "Must be at least 100.",
      details: { field: "pointsLimit" },
    });
  });

  it("passes on valid data without fields the schema does not know", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/validated",
      payload: { pointsLimit: 500, isAdmin: true },
    });

    expect(response.json()).toEqual({ pointsLimit: 500 });
  });

  it.each([
    ["broken JSON", "/validated", "application/json", "{", 400],
    ["an unknown content type", "/validated", "text/csv", "a,b", 415],
    ["a body that is too large", "/validated", "application/json", "1".repeat(1_100_000), 413],
    ["a malformed URL", "/%", "application/json", "{}", 400],
  ])("rejects %s with the same shape", async (_case, url, contentType, payload, status) => {
    const response = await app.inject({
      method: "POST",
      url,
      headers: { "content-type": contentType },
      payload,
    });

    expect(response.statusCode).toBe(status);
    expect(errorResponseSchema.parse(response.json()).error.code).toBe("BAD_REQUEST");
    expect(response.headers["x-request-id"]).toBeDefined();
  });
});

describe("request IDs", () => {
  let app: FastifyInstance;

  beforeEach(() => {
    app = buildApp({ LOG_LEVEL: "silent" });
  });

  afterEach(async () => {
    await app.close();
  });

  it("returns the caller's ID in the header and the error", async () => {
    const response = await app.inject({ url: "/nope", headers: { "x-request-id": "web_123" } });

    expect(response.headers["x-request-id"]).toBe("web_123");
    expect(errorResponseSchema.parse(response.json()).error.requestId).toBe("web_123");
  });

  it("creates a different ID for each request", async () => {
    const first = await app.inject("/health");
    const second = await app.inject("/health");

    expect(first.headers["x-request-id"]).toMatch(/^req_/);
    expect(second.headers["x-request-id"]).not.toBe(first.headers["x-request-id"]);
  });

  it.each(["", "a b", "x".repeat(65), '{"level":60}'])("replaces the unsafe ID %j", async (id) => {
    const response = await app.inject({ url: "/health", headers: { "x-request-id": id } });

    expect(response.headers["x-request-id"]).toMatch(/^req_/);
  });
});
