import { describe, expect, it } from "vitest";
import { z } from "zod";

import { AppError, toValidationError } from "./app-error.js";

describe("AppError", () => {
  it("takes its status from the code and can be shown to users", () => {
    const error = new AppError("NOT_FOUND", "We could not find that list.");

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ code: "NOT_FOUND", status: 404, expose: true });
  });

  it("hides server errors unless told otherwise", () => {
    expect(new AppError("INTERNAL_ERROR", "Disk is full").expose).toBe(false);
    expect(new AppError("INTERNAL_ERROR", "Try later", { expose: true }).expose).toBe(true);
  });

  it("keeps the original error", () => {
    const cause = new Error("original");

    expect(new AppError("INTERNAL_ERROR", "Failed", { cause }).cause).toBe(cause);
  });
});

describe("toValidationError", () => {
  const schema = z.object({
    pointsLimit: z.number().min(100, "Points limit must be at least 100."),
    entries: z.array(z.object({ name: z.string() })),
  });

  function validate(data: unknown): AppError {
    const { error } = schema.safeParse(data);
    if (!error) throw new Error("Expected the data to be invalid");
    return toValidationError(error);
  }

  it("uses the schema's message and names the field", () => {
    expect(validate({ pointsLimit: 5, entries: [] })).toMatchObject({
      code: "VALIDATION_FAILED",
      status: 400,
      message: "Points limit must be at least 100.",
      details: { field: "pointsLimit" },
    });
  });

  it("gives the full path of a nested field", () => {
    expect(validate({ pointsLimit: 100, entries: [{}] }).details).toEqual({
      field: "entries.0.name",
    });
  });

  it("leaves out the field when the problem is the whole value", () => {
    expect(validate("text").details).toBeUndefined();
  });
});
