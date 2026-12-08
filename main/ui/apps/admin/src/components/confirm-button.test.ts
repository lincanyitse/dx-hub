import { describe, expect, it } from "vitest";

import { confirmText, nextPhase } from "./confirm-button";

describe("ConfirmButton 状态机", () => {
  it("idle 点击进入 armed，armed 再点击进入 busy，busy 中保持", () => {
    expect(nextPhase("idle", "click")).toBe("armed");
    expect(nextPhase("armed", "click")).toBe("busy");
    expect(nextPhase("busy", "click")).toBe("busy");
  });

  it("armed 超时与 busy 结束（成功或失败）都回到 idle", () => {
    expect(nextPhase("armed", "timeout")).toBe("idle");
    expect(nextPhase("busy", "settled")).toBe("idle");
    expect(nextPhase("armed", "settled")).toBe("idle");
  });

  it("文案随阶段切换，armed 变化会触发名称播报", () => {
    expect(confirmText("idle")).toBe("删除");
    expect(confirmText("armed")).toBe("确认删除？");
    expect(confirmText("busy")).toBe("处理中…");
  });
});
