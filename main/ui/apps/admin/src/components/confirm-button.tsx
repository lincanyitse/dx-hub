import { useEffect, useRef, useState } from "react";

import { errorMessage } from "~/lib/api";

export type ConfirmPhase = "idle" | "armed" | "busy";

/** 两步确认的状态机。click：idle→armed、armed→busy、busy 保持；timeout 与 settled 都回 idle。 */
export function nextPhase(phase: ConfirmPhase, event: "click" | "timeout" | "settled"): ConfirmPhase {
  if (event === "click") {
    return phase === "idle" ? "armed" : "busy";
  }
  return "idle";
}

const LABEL = "删除";
const CONFIRM_LABEL = "确认删除？";
const TIMEOUT_MS = 4000;

/** 各阶段的按钮文案（armed 文案变化即名称播报）。 */
export function confirmText(phase: ConfirmPhase): string {
  if (phase === "armed") {
    return CONFIRM_LABEL;
  }
  if (phase === "busy") {
    return "处理中…";
  }
  return LABEL;
}

type ConfirmButtonProps = {
  onConfirm: () => Promise<unknown> | unknown;
  /** 失败回调，错误展示交给父级。 */
  onError?: (error: unknown) => void;
  name?: string;
};

/**
 * 行内两步确认：第一次点击进入 armed（文案变为确认提示），再点一次才真正执行；
 * armed 超时自动复原。失败回 idle 并经 onError 上交，组件内不渲染错误文案。
 */
export function ConfirmButton({ onConfirm, onError, name }: ConfirmButtonProps) {
  const [phase, setPhase] = useState<ConfirmPhase>("idle");
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
      }
    },
    [],
  );

  async function handleClick() {
    if (phase === "busy") {
      return;
    }
    if (phase === "idle") {
      setPhase("armed");
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
      }
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setPhase(nextPhase("armed", "timeout"));
      }, TIMEOUT_MS);
      return;
    }
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    setPhase("busy");
    try {
      await onConfirm();
      setPhase(nextPhase("busy", "settled"));
    } catch (error) {
      setPhase(nextPhase("busy", "settled"));
      onError?.(error);
    }
  }

  const text = confirmText(phase);
  return (
    <button
      type="button"
      className={`link danger${phase === "armed" ? " armed" : ""}`}
      onClick={() => void handleClick()}
      disabled={phase === "busy"}
      aria-label={`${text}${name ? `「${name}」` : ""}`}
    >
      {text}
    </button>
  );
}

/** 带行内错误展示的两步删除组合，页面直接用它替换裸删除按钮。 */
export function DeleteWithConfirm({ name, onConfirm }: { name: string; onConfirm: () => Promise<unknown> }) {
  const [error, setError] = useState("");
  return (
    <span className="confirm-wrap">
      <ConfirmButton name={name} onConfirm={onConfirm} onError={(caught) => setError(errorMessage(caught))} />
      {error ? (
        <span className="feedback error" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
