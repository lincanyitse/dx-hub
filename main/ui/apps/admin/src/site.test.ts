import { describe, expect, it } from "vitest";

import { adminDocumentTitle } from "./site";

describe("adminDocumentTitle", () => {
  it("prefixes the page name", () => {
    expect(adminDocumentTitle("仪表盘")).toBe("仪表盘 · 独阋 管理后台");
  });
});
