import { describe, expect, it } from "vitest";

import { buildContentPaths, EMPTY_SLUG } from "./prerender-paths";

describe("buildContentPaths", () => {
  it("lists content pages and derives category and tag pages from visible posts", () => {
    const paths = buildContentPaths(
      [{ slug: "alpha" }],
      [
        { slug: "p1", category: { slug: "notes" }, tags: [{ slug: "web" }] },
        { slug: "p2", category: { slug: "notes" }, tags: [{ slug: "web" }, { slug: "api" }] },
      ],
    );
    expect(paths).toEqual([
      "/works/alpha",
      "/blog/p1",
      "/blog/p2",
      "/blog/category/notes",
      "/blog/tag/web",
      "/blog/tag/api",
    ]);
  });

  it("falls back to placeholder paths when the site has no content yet", () => {
    expect(buildContentPaths([], [])).toEqual([
      `/works/${EMPTY_SLUG}`,
      `/blog/${EMPTY_SLUG}`,
      `/blog/category/${EMPTY_SLUG}`,
      `/blog/tag/${EMPTY_SLUG}`,
    ]);
  });
});
