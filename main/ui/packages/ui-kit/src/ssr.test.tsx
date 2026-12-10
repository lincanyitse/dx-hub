import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BackToTop, Pagination, ThemeToggle } from "./index";

/** 预渲染（SSR）冒烟：带 effect / window 访问的组件要能在无 DOM 环境渲染。 */
describe("SSR 冒烟", () => {
  it("ThemeToggle 可静态渲染", () => {
    expect(renderToStaticMarkup(createElement(ThemeToggle, {})).length).toBeGreaterThan(0);
  });

  it("BackToTop 首屏不渲染（effect 前不可见）", () => {
    expect(renderToStaticMarkup(createElement(BackToTop, {}))).toBe("");
  });

  it("Pagination 的 hrefFor 路径不依赖 window", () => {
    const html = renderToStaticMarkup(
      createElement(Pagination, { page: 1, pageCount: 3, hrefFor: (n: number) => `/p/${n}` }),
    );
    expect(html).toContain('href="/p/2"');
  });
});
