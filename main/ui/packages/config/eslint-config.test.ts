import { describe, expect, it } from "vitest";
import { createConfig } from "./eslint.config.js";

describe("createConfig", () => {
  it("returns lint rules", () => {
    const config = createConfig();
    expect(Array.isArray(config)).toBe(true);
    expect(config.length).toBeGreaterThan(0);
  });
});
