import { useSyncExternalStore } from "react";

type Theme = "system" | "light" | "dark";

const STORAGE_KEY = "dxhub-theme";
const LABELS: Record<Theme, string> = { system: "跟随系统", light: "浅色", dark: "深色" };
const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 页面 head 里的内联脚本已经把保存的主题写到了 <html data-theme>，这里直接读它。 */
function readTheme(): Theme {
  const current = document.documentElement.dataset.theme;
  return current === "light" || current === "dark" ? current : "system";
}

function applyTheme(next: Theme) {
  try {
    if (next === "system") {
      localStorage.removeItem(STORAGE_KEY);
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem(STORAGE_KEY, next);
      document.documentElement.dataset.theme = next;
    }
  } catch {
    // 隐私模式下 localStorage 可能不可用，主题只在当前页面生效。
  }
  listeners.forEach((listener) => listener());
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "system" as Theme);
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={() => applyTheme(NEXT[theme])}
      aria-label={`主题：${LABELS[theme]}，点击切换`}
    >
      {LABELS[theme]}
    </button>
  );
}
