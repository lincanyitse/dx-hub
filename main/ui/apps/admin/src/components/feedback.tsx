import { useState } from "react";

import { errorMessage } from "~/lib/api";

export type FeedbackState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "ok"; text: string }
  | { kind: "error"; text: string };

/** 包住一次保存动作，统一给出「保存中 / 成功 / 失败原因」，后台每个操作都有明确反馈。 */
export function useFeedback() {
  const [state, setState] = useState<FeedbackState>({ kind: "idle" });

  async function run(action: () => Promise<unknown>, okText = "已保存"): Promise<boolean> {
    setState({ kind: "saving" });
    try {
      await action();
      setState({ kind: "ok", text: okText });
      return true;
    } catch (error) {
      setState({ kind: "error", text: errorMessage(error) });
      return false;
    }
  }

  return { state, run };
}

export function Feedback({ state }: { state: FeedbackState }) {
  if (state.kind === "idle") {
    return null;
  }
  if (state.kind === "saving") {
    return (
      <p className="feedback" role="status">
        处理中…
      </p>
    );
  }
  return (
    <p className={`feedback ${state.kind}`} role={state.kind === "error" ? "alert" : "status"}>
      {state.text}
    </p>
  );
}
