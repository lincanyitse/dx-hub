// 博客页弹窗联动验证。
// 注意：CDP 合成按键产生的 dialog cancel 事件不可取消（Headless Chrome 限制，已对原生 dialog 最小复现），
// 所以 Esc 路径用 JS 派发可取消的 cancel 事件驱动——走的正是组件里的原生监听代码路径。
// 真实键盘产生的 cancel 可取消，行为由规范保证（见 dialog-minimal.mjs 变体 C）。
export default async function flow({ evalJs, shot }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const results = {};

  // 对最上层的 dialog 派发可取消 cancel（等价于真实 Esc 触发我们的原生监听）
  const esc = () =>
    evalJs(`(() => {
      const ds = [...document.querySelectorAll('dialog.modal')].filter(d => d.open);
      const top = ds[ds.length - 1];
      if (top) top.dispatchEvent(new Event('cancel', { cancelable: true }));
      return ds.length;
    })()`);

  await evalJs(
    `(async () => { await new Promise(r => { const t = setInterval(() => { if (document.querySelector('tbody tr')) { clearInterval(t); r(); } }, 150); setTimeout(r, 8000); }); })()`,
  );

  // 1. 点「编辑」：弹窗打开、焦点落在第一个字段、表格行高亮
  await evalJs(`[...document.querySelectorAll('tbody tr button')].find(b => b.textContent.trim() === '编辑')?.click()`);
  await sleep(500);
  results.openDialog = await evalJs(`document.querySelector('dialog.modal')?.open ?? false`);
  results.focusTarget = await evalJs(`(() => { const a = document.activeElement; return a ? a.tagName + (a.id ? '#' + a.id : '') : 'none'; })()`);
  results.rowActive = await evalJs(`!!document.querySelector('tr.row-active')`);
  await shot('var/shots/f-posts-modal-open.png');

  // 2. 未修改按 Esc：关窗且焦点回到触发按钮（或新建按钮兜底）
  results.openCountBeforeEsc = await esc();
  await sleep(400);
  results.escCleanClosed = await evalJs(`!document.querySelector('dialog.modal').open`);
  results.focusAfterEsc = await evalJs(`(() => { const a = document.activeElement; return a ? (a.textContent.trim() || a.tagName) : 'none'; })()`);

  // 3. 改一个字段后 Esc：弹嵌套确认（外层+内层共 2 个）；再按 Esc 只关嵌套层，外层仍打开
  await evalJs(`[...document.querySelectorAll('tbody tr button')].find(b => b.textContent.trim() === '编辑')?.click()`);
  await sleep(400);
  results.originalTitle = await evalJs(`document.querySelector('dialog.modal input').value`);
  await evalJs(`(() => {
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const input = document.querySelector('dialog.modal input');
    set.call(input, input.value + '-x');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(300);
  results.nestedOpenCount = await esc();
  await sleep(400);
  results.afterDirtyEsc = await evalJs(`(() => { const ds = [...document.querySelectorAll('dialog.modal')]; return { openCount: ds.filter(d => d.open).length, outerOpen: ds[0]?.open ?? false, nestedOpen: ds[1]?.open ?? false }; })()`);
  await shot('var/shots/f-posts-nested-confirm.png');
  await esc();
  await sleep(400);
  results.afterNestedEsc = await evalJs(`(() => { const ds = [...document.querySelectorAll('dialog.modal')]; return { openCount: ds.filter(d => d.open).length, outerOpen: ds[0]?.open ?? false }; })()`);

  // 4. backdrop 判定：卡片内按下、背景松开 → 不关；背景按下并松开 → requestClose（脏 → 嵌套确认又出现）
  results.dragFromCardKeepsOpen = await evalJs(`(() => {
    const dlg = document.querySelector('dialog.modal');
    const card = dlg.querySelector('.modal-card');
    const opts = { bubbles: true, cancelable: true, view: window };
    card.dispatchEvent(new MouseEvent('mousedown', opts));
    dlg.dispatchEvent(new MouseEvent('mouseup', opts));
    dlg.dispatchEvent(new MouseEvent('click', opts));
    return dlg.open;
  })()`);
  results.backdropClickReopensConfirm = await evalJs(`(() => {
    const dlg = document.querySelector('dialog.modal');
    const opts = { bubbles: true, cancelable: true, view: window };
    dlg.dispatchEvent(new MouseEvent('mousedown', opts));
    dlg.dispatchEvent(new MouseEvent('mouseup', opts));
    dlg.dispatchEvent(new MouseEvent('click', opts));
    return { outerOpen: dlg.open, openDialogs: [...document.querySelectorAll('dialog.modal')].filter(d => d.open).length };
  })()`);

  // 5. 点「放弃修改」：全部关闭
  await evalJs(`[...document.querySelectorAll('dialog.modal button')].find(b => b.textContent.trim() === '放弃修改')?.click()`);
  await sleep(400);
  results.discardedClosed = await evalJs(`[...document.querySelectorAll('dialog.modal')].every(d => !d.open)`);

  // 6. 编辑保存：抓 PUT body，断言表单字段更新、原字段保留；最后改回原标题恢复数据
  await evalJs(`(() => {
    window.__captured = [];
    window.__origFetch = window.fetch;
    window.fetch = function (...args) {
      return window.__origFetch.apply(this, args).then((res) => {
        try {
          window.__captured.push({ url: String(args[0]), method: args[1]?.method ?? 'GET', body: args[1]?.body ? JSON.parse(args[1].body) : null });
        } catch (e) { /* 非 JSON 体忽略 */ }
        return res;
      });
    };
  })()`);
  await evalJs(`[...document.querySelectorAll('tbody tr button')].find(b => b.textContent.trim() === '编辑')?.click()`);
  await sleep(400);
  await evalJs(`(() => {
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const input = document.querySelector('dialog.modal input');
    set.call(input, input.value + '-cdp');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await evalJs(`[...document.querySelectorAll('dialog.modal button')].find(b => b.textContent.trim() === '保存修改')?.click()`);
  await sleep(900);
  results.putBody = await evalJs(`(() => {
    const c = window.__captured.find(x => x.method === 'PUT' && x.url.includes('/posts/'));
    return c ? { title: c.body.title, hasSlug: typeof c.body.slug === 'string', hasBodyMd: 'bodyMd' in c.body, tagSlugsIsArray: Array.isArray(c.body.tagSlugs) } : null;
  })()`);
  results.afterSave = await evalJs(`(() => ({ dialogClosed: !document.querySelector('dialog.modal').open, pageNotice: document.body.innerText.includes('已更新') }))()`);
  await evalJs(`window.fetch = window.__origFetch; delete window.__origFetch; delete window.__captured; 'restored'`);

  // 7. 改回原标题，恢复演示数据
  await evalJs(`[...document.querySelectorAll('tbody tr button')].find(b => b.textContent.trim() === '编辑')?.click()`);
  await sleep(400);
  await evalJs(`(() => {
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const input = document.querySelector('dialog.modal input');
    set.call(input, ${JSON.stringify(results.originalTitle ?? '')});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await evalJs(`[...document.querySelectorAll('dialog.modal button')].find(b => b.textContent.trim() === '保存修改')?.click()`);
  await sleep(900);
  results.dataRestored = await evalJs(`!document.querySelector('dialog.modal').open`);

  return results;
}
