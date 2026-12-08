import { describe, expect, it } from "vitest";

import { isHealth } from "./index";

describe("isHealth", () => {
  it("accepts a health payload", () => {
    expect(isHealth({ status: "degraded", database: "down", version: "0.1.0" })).toBe(true);
  });

  it("rejects an error envelope", () => {
    expect(isHealth({ code: "http_404", message: "Not Found" })).toBe(false);
  });
});
