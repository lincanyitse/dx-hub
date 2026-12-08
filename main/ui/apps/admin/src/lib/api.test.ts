import { ApiError } from "@dx-hub/api-client";
import { describe, expect, it } from "vitest";

import { errorMessage, fromLocalInput, parseTagSlugs, toLocalInput } from "./api";

describe("errorMessage", () => {
  it("lists field names for validation errors", () => {
    const error = new ApiError(422, "validation_error", "Request validation failed", [
      { field: "email", message: "无效" },
      { field: "message", message: "必填" },
    ]);
    expect(errorMessage(error)).toBe("email：无效；message：必填");
  });

  it("uses the server message for business errors", () => {
    expect(errorMessage(new ApiError(409, "slug_taken", "slug 已被占用"))).toBe("slug 已被占用");
  });

  it("does not leak unknown error details", () => {
    expect(errorMessage(new TypeError("Failed to fetch"))).toBe("网络错误，请稍后重试");
  });
});

describe("datetime-local helpers", () => {
  it("round-trips an instant through the local input format", () => {
    const iso = "2026-12-08T01:30:00.000Z";
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
  });

  it("treats empty values as no date", () => {
    expect(toLocalInput(null)).toBe("");
    expect(fromLocalInput("")).toBeNull();
  });
});

describe("parseTagSlugs", () => {
  it("splits on ASCII and full-width commas and normalises", () => {
    expect(parseTagSlugs("Web, Open Source，前端 ,, ")).toEqual(["web", "open-source", "前端"]);
  });
});
