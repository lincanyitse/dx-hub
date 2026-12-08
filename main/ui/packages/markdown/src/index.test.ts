import { describe, expect, it } from "vitest";

import { estimateReadingMinutes, renderMarkdown } from "./index";

describe("renderMarkdown", () => {
  it("removes scripts, javascript links, and event handlers", async () => {
    const { html } = await renderMarkdown(
      "<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n<img src=x onerror=alert(1)>",
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("onerror");
  });

  it("keeps a safe link", async () => {
    const { html } = await renderMarkdown("[站点](https://example.com)");
    expect(html).toContain('href="https://example.com"');
  });

  it("builds a toc whose ids match the rendered headings", async () => {
    const { html, toc } = await renderMarkdown("## Node.js 入门\n\n### 安装 & 配置\n\n正文");
    expect(toc.map((item) => item.text)).toEqual(["Node.js 入门", "安装 & 配置"]);
    for (const item of toc) {
      expect(html).toContain(`id="${item.id}"`);
    }
  });

  it("falls back to plain text for unsupported code languages", async () => {
    const { html } = await renderMarkdown("```cobol\nDISPLAY 'HI'\n```");
    expect(html).toContain('class="language-text"');
  });
});

describe("estimateReadingMinutes", () => {
  it("counts Chinese characters and English words separately", () => {
    expect(estimateReadingMinutes("字".repeat(800))).toBe(2);
    expect(estimateReadingMinutes(Array(440).fill("word").join(" "))).toBe(2);
    expect(estimateReadingMinutes("短")).toBe(1);
  });
});
