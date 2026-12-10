import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime } from "./format";

describe("format", () => {
  it("formatDate 取 ISO 前 10 位，不受时区影响", () => {
    expect(formatDate("2026-12-08T23:30:00Z")).toBe("2026-12-08");
    expect(formatDate(null)).toBe("—");
    expect(formatDate(undefined, "暂无")).toBe("暂无");
  });

  it("formatDateTime 返回本地化时间，空值有占位", () => {
    expect(formatDateTime("2026-12-08T00:00:00Z")).toMatch(/2026/);
    expect(formatDateTime(null)).toBe("—");
  });
});
