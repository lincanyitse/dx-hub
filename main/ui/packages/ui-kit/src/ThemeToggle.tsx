import { useSyncExternalStore } from "react";

import styles from "./ThemeToggle.module.css";

type Theme = "system" | "light" | "dark";

const DEFAULT_STORAGE_KEY = "dxhub-theme";
const LABELS: Record<Theme, string> = { system: "跟随系统", light: "浅色", dark: "深色" };
const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 首屏内联脚本已经把保存的主题写到 <html data-theme>，这里直接读它。 */
function readTheme(): Theme {
  const current = document.documentElement.dataset.theme;
  return current === "light" || current === "dark" ? current : "system";
}

function applyTheme(storageKey: string, next: Theme) {
  try {
    if (next === "system") {
      localStorage.removeItem(storageKey);
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem(storageKey, next);
      document.documentElement.dataset.theme = next;
    }
  } catch {
    // 隐私模式下 localStorage 可能不可用，主题只在当前页面生效。
  }
  listeners.forEach((listener) => listener());
}

export function ThemeToggle({ storageKey = DEFAULT_STORAGE_KEY }: { storageKey?: string }) {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "system" as Theme);
  return (
    <button
      type="button"
      className={styles.toggle}
      onClick={() => applyTheme(storageKey, NEXT[theme])}
      aria-label={`主题：${LABELS[theme]}，点击切换`}
    >
      {LABELS[theme]}
    </button>
  );
}
