/** flow 脚本的共用工具：fetch 记录、等待表/面板、填 React 受控输入。 */

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 注入 fetch 记录层并整页刷新。页面模块的访问令牌在内存里、由 adminFetch 加请求头，
 * 直接 window.fetch 拿不到鉴权效果；包一层可同时记录请求体和克隆的响应体。
 * 返回 { identifier, remove }，remove 会移除注入脚本（已加载的页面仍带着记录层）。
 */
export async function installFetchRecorder(send) {
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__captured = [];
      window.__origFetch = window.fetch.bind(window);
      window.fetch = function (...args) {
        return window.__origFetch(...args).then((res) => {
          try {
            const entry = { url: String(args[0]), method: args[1]?.method ?? 'GET', status: res.status, json: null };
            res.clone().json().then((j) => { entry.json = j; }).catch(() => {});
            window.__captured.push(entry);
          } catch (e) { /* 忽略 */ }
          return res;
        });
      };`,
  });
  await send('Page.reload', {});
  await sleep(3500);
  return {
    identifier,
    remove: () => send('Page.removeScriptToEvaluateOnNewDocument', { identifier }),
  };
}

/** 轮询直到 selector 命中（默认 8 秒），用于等列表渲染出来。 */
export async function waitFor(evalJs, selector, timeoutMs = 8000) {
  await evalJs(`(async () => {
    await new Promise((resolve) => {
      const timer = setInterval(() => {
        if (document.querySelector(${JSON.stringify(selector)})) { clearInterval(timer); resolve(); }
      }, 150);
      setTimeout(resolve, ${timeoutMs});
    });
  })()`);
}

/** 给 React 受控输入赋值：必须走原生 setter 再派发 input 事件。 */
export async function setInput(evalJs, selector, value) {
  await evalJs(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
}
