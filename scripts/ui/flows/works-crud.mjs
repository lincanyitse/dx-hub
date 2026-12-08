// 作品页验证：PUT 保留 sortOrder/links、新建弹窗、两步删除（armed→超时复原→确认）、
// 删除失败行内错误、列表 500 错误条 + 重试。
// 页面模块的访问令牌在内存里、由 adminFetch 加请求头；直接 window.fetch 拿不到 401。
// 用注入脚本包一层 fetch 全程记录（含响应体克隆），既拿得到鉴权后的 GET，也抓得到 PUT/POST/DELETE。
import { installFetchRecorder, sleep } from "./_helpers.mjs";

export default async function flow({ evalJs, shot, send }) {
  const results = {};
  const tempTitle = "cdp-tmp-work";

  const recorder = await installFetchRecorder(send);

  const waitTable = () =>
    evalJs(`(async () => { await new Promise(r => { const t = setInterval(() => { if (document.querySelector('tbody tr')) { clearInterval(t); r(); } }, 150); setTimeout(r, 8000); }); })()`);
  await waitTable();

  // 1. 从捕获的 GET /works 里拿基准数据
  results.before = await evalJs(`(() => {
    const c = window.__captured.find(x => x.method === 'GET' && x.url.includes('/api/v1/admin/works'));
    const list = Array.isArray(c?.json) ? c.json : [];
    const w = list.find(x => x.slug === 'sample-work') ?? list[0];
    return w ? { id: w.id, title: w.title, sortOrder: w.sortOrder, links: w.links } : null;
  })()`);

  // 2. 编辑保存：从捕获里找 PUT，断言 sortOrder 与 links 原样保留
  await evalJs(`[...document.querySelectorAll('tbody tr button')].find(b => b.textContent.trim() === '编辑')?.click()`);
  await sleep(400);
  await evalJs(`[...document.querySelectorAll('dialog.modal button')].find(b => b.textContent.trim() === '保存修改')?.click()`);
  await sleep(900);
  results.putBody = await evalJs(`(() => {
    const c = [...window.__captured].reverse().find(x => x.method === 'PUT' && x.url.includes('/works/'));
    return c?.json ? { sortOrder: c.json.sortOrder, links: c.json.links } : null;
  })()`);
  results.sortOrderPreserved = results.putBody?.sortOrder === results.before?.sortOrder;
  results.linksPreserved = JSON.stringify(results.putBody?.links) === JSON.stringify(results.before?.links);

  // 3. 新建一个临时作品（走弹窗表单）
  await evalJs(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '新建作品')?.click()`);
  await sleep(400);
  await evalJs(`(() => {
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const inputs = [...document.querySelectorAll('dialog.modal input')];
    set.call(inputs[0], '${tempTitle}');
    inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
    set.call(inputs[1], 'cdp-tmp-work');
    inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await evalJs(`[...document.querySelectorAll('dialog.modal button')].find(b => b.textContent.trim() === '创建作品')?.click()`);
  await sleep(900);
  results.createdRow = await evalJs(`[...document.querySelectorAll('tbody tr')].some(tr => tr.textContent.includes('${tempTitle}'))`);
  results.createNotice = await evalJs(`document.body.innerText.includes('已创建')`);
  results.postBody = await evalJs(`(() => {
    const c = [...window.__captured].reverse().find(x => x.method === 'POST' && x.url.includes('/works'));
    return c?.json ? { title: c.json.title, slug: c.json.slug, status: c.json.status } : null;
  })()`);

  // 4. 两步删除：armed 文案 → 超时复原 → 再点两次真正删除
  await evalJs(`(() => {
    const row = [...document.querySelectorAll('tbody tr')].find(tr => tr.textContent.includes('${tempTitle}'));
    window.__delBtn = [...row.querySelectorAll('button')].find(b => b.textContent.trim() === '删除');
    window.__delBtn.click();
  })()`);
  await sleep(200);
  results.armedText = await evalJs(`window.__delBtn.textContent.trim()`);
  await shot('var/shots/f-works-armed.png');
  await sleep(4600);
  results.restoredText = await evalJs(`window.__delBtn.textContent.trim()`);
  await evalJs(`window.__delBtn.click()`);
  await sleep(250);
  results.busyOrConfirmText = await evalJs(`window.__delBtn.textContent.trim()`);
  await evalJs(`window.__delBtn.click()`);
  await sleep(900);
  results.rowDeleted = await evalJs(`![...document.querySelectorAll('tbody tr')].some(tr => tr.textContent.includes('${tempTitle}'))`);

  // 5. 删除失败：在记录层之上再 stub DELETE 返回 500 → 行内错误 + 按钮可再点
  await evalJs(`(() => {
    window.__layerFetch = window.fetch;
    window.fetch = function (...args) {
      if ((args[1]?.method ?? 'GET') === 'DELETE') {
        return Promise.resolve(new Response(JSON.stringify({ code: 'stub', message: '删除失败（测试）' }), { status: 500 }));
      }
      return window.__layerFetch.apply(this, args);
    };
  })()`);
  await evalJs(`(() => {
    const row = document.querySelector('tbody tr');
    window.__delBtn2 = [...row.querySelectorAll('button')].find(b => b.textContent.trim() === '删除');
    window.__delBtn2.click();
  })()`);
  await sleep(250);
  await evalJs(`window.__delBtn2.click()`);
  await sleep(700);
  results.deleteFailure = await evalJs(`(() => {
    const wrap = window.__delBtn2.closest('.confirm-wrap');
    const err = wrap?.querySelector('.feedback.error');
    return { inlineError: !!err && err.textContent.length > 0, buttonEnabled: !window.__delBtn2.disabled, buttonText: window.__delBtn2.textContent.trim() };
  })()`);
  await shot('var/shots/f-works-delete-error.png');
  await evalJs(`window.fetch = window.__layerFetch; delete window.__layerFetch; 'ok'`);
  await sleep(4200); // 等 armed 超时复原，避免残留状态

  // 6. 列表加载失败：换成 GET stub，整页刷新，断言错误条 + 重试；移除后恢复
  const stub = await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.fetch = ((orig) => function (...a) { if (String(a[0]).includes('/api/v1/admin/works') && !(a[1]?.method)) return Promise.resolve(new Response(JSON.stringify({ code: 'stub', message: 'x' }), { status: 500 })); return orig.apply(this, a); })(window.fetch.bind(window));`,
  });
  await send('Page.reload', {});
  await sleep(3500);
  results.loadFailedBar = await evalJs(`(() => ({
    errorText: document.body.innerText.includes('作品列表加载失败'),
    retryButton: [...document.querySelectorAll('button')].some(b => b.textContent.trim() === '重试'),
  }))()`);
  await shot('var/shots/f-works-load-failed.png');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: stub.identifier ?? stub });
  await send('Page.reload', {});
  await sleep(3500);
  results.recovered = await evalJs(`!!document.querySelector('tbody tr')`);
  await recorder.remove();

  return results;
}
