import { describe, expect, it } from "vitest";

import { renderMarkdown } from "./index";

describe("renderMarkdown", () => {
  it("removes scripts and javascript links", async () => {
    const { html } = await renderMarkdown('<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n<img src=x onerror=alert(1)>');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("onerror");
  });

  it("keeps a safe link and reports reading time", async () => {
    const result = await renderMarkdown("# 标题\n\n[站点](https://example.com)");
    expect(result.html).toContain("https://example.com");
    expect(result.toc[0]?.text).toContain("标题");
    expect(result.readingMinutes).toBeGreaterThan(0);
  });
});
