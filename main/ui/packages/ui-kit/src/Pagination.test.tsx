import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Pagination } from "./Pagination";

describe("Pagination", () => {
  it("只有一页时不渲染", () => {
    const { container } = render(<Pagination page={1} pageCount={1} />);
    expect(container.innerHTML).toBe("");
  });

  it("第一页禁用上一页，最后一页禁用下一页", () => {
    const { rerender } = render(<Pagination page={1} pageCount={3} />);
    expect(screen.getByText("上一页").getAttribute("aria-disabled")).toBe("true");
    rerender(<Pagination page={3} pageCount={3} />);
    expect(screen.getByText("下一页").getAttribute("aria-disabled")).toBe("true");
  });

  it("当前页用 aria-current 标记", () => {
    render(<Pagination page={2} pageCount={3} />);
    expect(screen.getByText("2").getAttribute("aria-current")).toBe("page");
  });

  it("hrefFor 时渲染链接（预渲染可用），否则用按钮并回调", () => {
    const { rerender } = render(<Pagination page={1} pageCount={2} hrefFor={(page) => `/blog/page/${page}`} />);
    expect(screen.getByRole("link", { name: "下一页" }).getAttribute("href")).toBe("/blog/page/2");

    const onChange = vi.fn();
    rerender(<Pagination page={1} pageCount={2} onChange={onChange} />);
    screen.getByRole("button", { name: "下一页" }).click();
    expect(onChange).toHaveBeenCalledWith(2);
  });
});
