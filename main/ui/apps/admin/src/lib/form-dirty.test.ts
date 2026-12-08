import { describe, expect, it } from "vitest";

import { isDirty, snapshotOf } from "./form-dirty";

describe("表单脏检查", () => {
  it("与初始快照一致时不脏", () => {
    const initial = { title: "你好", slug: "hello", tags: "" };
    expect(isDirty(snapshotOf(initial), { title: "你好", slug: "hello", tags: "" })).toBe(false);
  });

  it("任意字段变化都算脏", () => {
    const snapshot = snapshotOf({ title: "你好", slug: "hello" });
    expect(isDirty(snapshot, { title: "你好2", slug: "hello" })).toBe(true);
    expect(isDirty(snapshot, { title: "你好", slug: "hello-2" })).toBe(true);
  });

  it("改回原值后不再脏", () => {
    const initial = { title: "你好" };
    const snapshot = snapshotOf(initial);
    expect(isDirty(snapshot, { title: "改过的" })).toBe(true);
    expect(isDirty(snapshot, initial)).toBe(false);
  });
});
