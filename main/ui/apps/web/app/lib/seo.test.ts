import { describe, expect, it } from "vitest";

import { buildMeta } from "./seo";

describe("buildMeta", () => {
  it("builds title, description, canonical, and Open Graph tags", () => {
    const meta = buildMeta("简历", "结构化简历", "/resume");
    expect(meta).toContainEqual({ title: "简历 · 独阋" });
    expect(meta).toContainEqual({ name: "description", content: "结构化简历" });
    expect(meta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "http://127.0.0.1:5173/resume",
    });
    expect(meta).toContainEqual({ property: "og:title", content: "简历 · 独阋" });
    expect(meta).toContainEqual({ property: "og:type", content: "website" });
  });

  it("adds noindex only when asked", () => {
    expect(buildMeta("x", "y", "/x")).not.toContainEqual({ name: "robots", content: "noindex" });
    expect(buildMeta("x", "y", "/x", { noindex: true })).toContainEqual({
      name: "robots",
      content: "noindex",
    });
  });
});
