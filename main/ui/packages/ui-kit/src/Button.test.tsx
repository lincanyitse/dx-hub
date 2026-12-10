import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Button, buttonClassName } from "./Button";

describe("Button", () => {
  it("渲染子节点并应用 primary 默认样式", () => {
    render(<Button>保存</Button>);
    const button = screen.getByRole("button", { name: "保存" });
    expect(button.className).toContain("button");
    expect(button.textContent).toBe("保存");
  });

  it("loading 时禁用并标记 aria-busy", () => {
    render(<Button loading>保存</Button>);
    const button = screen.getByRole("button") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
  });

  it("variant 与 size 生成对应类名，buttonClassName 与组件一致", () => {
    render(
      <Button variant="secondary" size="sm">
        取消
      </Button>,
    );
    const rendered = screen.getByRole("button", { name: "取消" }).className;
    expect(rendered).toContain("secondary");
    expect(rendered).toContain("sm");
    expect(buttonClassName({ variant: "secondary", size: "sm" })).toBe(rendered);
  });
});
