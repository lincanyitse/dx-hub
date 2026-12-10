import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Field, fieldAria } from "./Field";

describe("Field", () => {
  it("label 与输入框通过 htmlFor 关联，必填标记可达", () => {
    render(
      <Field label="标题" htmlFor="title" required>
        <input id="title" />
      </Field>,
    );
    const input = screen.getByLabelText("标题 *");
    expect(input.id).toBe("title");
  });

  it("有错误时渲染错误信息并与输入框描述关联", () => {
    const error = "slug 只能包含小写字母";
    render(
      <Field label="slug" htmlFor="slug" error={error}>
        <input id="slug" {...fieldAria("slug", error)} />
      </Field>,
    );
    expect(screen.getByRole("alert").textContent).toBe(error);
    expect(screen.getByLabelText("slug").getAttribute("aria-describedby")).toBe("slug-error");
    expect(screen.getByLabelText("slug").getAttribute("aria-invalid")).toBe("true");
  });

  it("无错误时 fieldAria 返回空对象，提示文案显示", () => {
    render(
      <Field label="邮箱" htmlFor="email" hint="不会公开">
        <input id="email" {...fieldAria("email")} />
      </Field>,
    );
    expect(screen.getByText("不会公开")).toBeTruthy();
    expect(screen.getByLabelText("邮箱").getAttribute("aria-invalid")).toBeNull();
    expect(fieldAria("email")).toEqual({});
  });
});
