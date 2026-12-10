// 组件测试需要 jsdom（文件首行加 `// @vitest-environment jsdom`），这里只补最小浏览器 API。
if (typeof window !== "undefined") {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;

  window.scrollTo ??= (() => {}) as typeof window.scrollTo;
}
