import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StatusBadge } from "./StatusBadge";

describe("StatusBadge", () => {
  it("renders the health summary", () => {
    const html = renderToStaticMarkup(
      <StatusBadge status="ok" database="up" version="0.1.0" />,
    );
    expect(html).toContain("正常");
    expect(html).toContain("数据库 up");
    expect(html).toContain("0.1.0");
  });
});
