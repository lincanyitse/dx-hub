import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ConfirmDialog, Modal } from "../components/modal";

describe("Modal", () => {
  it("open 时渲染 children，关闭时不渲染（关闭即卸载，表单 state 随之重置）", () => {
    const child: ReactNode = createElement("p", null, "弹窗内容");
    const openHtml = renderToStaticMarkup(
      createElement(Modal, { open: true, title: "编辑", onClose: () => {}, children: child }),
    );
    expect(openHtml).toContain("弹窗内容");
    expect(openHtml).toContain('class="modal"');

    const closedHtml = renderToStaticMarkup(
      createElement(Modal, { open: false, title: "编辑", onClose: () => {}, children: child }),
    );
    expect(closedHtml).not.toContain("弹窗内容");
  });

  it("标题用 aria-labelledby 关联到 h2", () => {
    const html = renderToStaticMarkup(
      createElement(Modal, {
        open: true,
        title: "编辑文章",
        onClose: () => {},
        children: createElement("p", null, "子节点"),
      }),
    );
    expect(html).toMatch(/aria-labelledby="[^"]+"/);
    expect(html).toContain("<h2");
  });

  it("ConfirmDialog 渲染确认与取消按钮", () => {
    const html = renderToStaticMarkup(
      createElement(ConfirmDialog, { open: true, onConfirm: () => {}, onCancel: () => {} }),
    );
    expect(html).toContain("放弃修改");
    expect(html).toContain("继续编辑");
  });
});
