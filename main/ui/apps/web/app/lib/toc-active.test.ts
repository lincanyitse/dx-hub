import { describe, expect, it } from "vitest";

import { pickActiveHeading } from "./toc-active";

describe("pickActiveHeading", () => {
  const headings = [
    { id: "a", top: 100 },
    { id: "b", top: 300 },
    { id: "c", top: 600 },
  ];

  it("没有标题时返回 null", () => {
    expect(pickActiveHeading([], 0)).toBeNull();
  });

  it("都没滚过阅读线时返回第一个", () => {
    expect(pickActiveHeading(headings, 50)).toBe("a");
  });

  it("返回最后一个已滚过的标题", () => {
    expect(pickActiveHeading(headings, 350)).toBe("b");
    expect(pickActiveHeading(headings, 900)).toBe("c");
  });

  it("正好在边界上算已滚过", () => {
    expect(pickActiveHeading(headings, 300)).toBe("b");
  });
});
