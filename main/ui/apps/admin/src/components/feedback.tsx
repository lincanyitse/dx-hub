import { Alert } from "@dx-hub/ui-kit";
import { useToast } from "@dx-hub/ui-kit/toast";
import { useState } from "react";

import { errorMessage } from "~/lib/api";

export type FeedbackState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "ok"; text: string }
  | { kind: "error"; text: string };

/** 包住一次保存动作：成功走 Toast 自动消失，错误留在页面内展示。 */
export function useFeedback() {
  const [state, setState] = useState<FeedbackState>({ kind: "idle" });
  const toast = useToast();

  async function run(action: () => Promise<unknown>, okText = "已保存"): Promise<boolean> {
    setState({ kind: "saving" });
    try {
      await action();
      setState({ kind: "ok", text: okText });
      toast.show(okText, "ok");
      return true;
    } catch (error) {
      setState({ kind: "error", text: errorMessage(error) });
      return false;
    }
  }

  /** 不经由动作直接给出一条成功提示（弹窗保存成功后由页面级展示）。 */
  function notify(text: string) {
    setState({ kind: "ok", text });
    toast.show(text, "ok");
  }

  return { state, run, notify };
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
  if (state.kind === "ok") {
    // 成功提示由 Toast 承担，页面内不再常驻。
    return null;
  }
  return <Alert tone="danger">{state.text}</Alert>;
}
