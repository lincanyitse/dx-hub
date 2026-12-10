import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Badge } from "./Badge";
import { Chip, ChipButton } from "./Chip";

describe("Badge", () => {
  it("默认中性色，指定 tone 时带对应类名", () => {
    const { rerender } = render(<Badge>草稿</Badge>);
    expect(screen.getByText("草稿").className).toContain("badge");
    rerender(<Badge tone="ok">已发布</Badge>);
    expect(screen.getByText("已发布").className).toContain("ok");
  });
});

describe("Chip", () => {
  it("展示型 Chip 渲染为链接", () => {
    render(<Chip href="/blog/tag/ts">TypeScript</Chip>);
    expect(screen.getByRole("link", { name: "TypeScript" }).getAttribute("href")).toBe("/blog/tag/ts");
  });

  it("ChipButton 用 aria-pressed 表达选中，点击回调可触发", () => {
    const onClick = vi.fn();
    render(
      <ChipButton pressed onClick={onClick}>
        全部
      </ChipButton>,
    );
    const button = screen.getByRole("button", { name: "全部" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    button.click();
    expect(onClick).toHaveBeenCalledOnce();
  });
});
