import { describe, expect, it } from "vitest";

import { ApiError, isHealth, readJson } from "./index";

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("isHealth", () => {
  it("accepts a health payload", () => {
    expect(isHealth({ status: "degraded", database: "down", version: "0.1.0" })).toBe(true);
  });

  it("rejects an error envelope", () => {
    expect(isHealth({ code: "http_404", message: "Not Found" })).toBe(false);
  });
});

describe("readJson", () => {
  it("returns the body for a successful response", async () => {
    await expect(readJson(jsonResponse(200, { ok: true }))).resolves.toEqual({ ok: true });
  });

  it("tolerates an empty 204 response", async () => {
    await expect(readJson(new Response(null, { status: 204 }))).resolves.toEqual({});
  });

  it("throws an ApiError that carries the code and field details", async () => {
    const response = jsonResponse(422, {
      code: "validation_error",
      message: "Request validation failed",
      details: [{ field: "email", message: "not valid" }],
    });
    const error = await readJson(response).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(422);
    expect(apiError.code).toBe("validation_error");
    expect(apiError.details).toEqual([{ field: "email", message: "not valid" }]);
  });

  it("falls back to a generic error when the body is not JSON", async () => {
    const error = await readJson(new Response("oops", { status: 502 })).catch((caught: unknown) => caught);
    expect((error as ApiError).status).toBe(502);
    expect((error as ApiError).details).toEqual([]);
  });
});
