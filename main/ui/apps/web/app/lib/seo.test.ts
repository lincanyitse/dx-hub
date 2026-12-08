import { describe, expect, it } from "vitest";

import { buildMeta } from "./seo";

describe("buildMeta", () => {
  it("builds title, description, and canonical", () => {
    expect(buildMeta("简历", "结构化简历", "/resume")).toEqual([
      { title: "简历 · 独阋" },
      { name: "description", content: "结构化简历" },
      { tagName: "link", rel: "canonical", href: "http://127.0.0.1:5173/resume" },
    ]);
  });
});
