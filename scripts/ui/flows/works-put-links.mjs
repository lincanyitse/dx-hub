// 编辑带 links 的「示例作品」，断言 PUT 响应里 links 与 sortOrder 原样保留。
import { installFetchRecorder, sleep } from "./_helpers.mjs";

export default async function flow({ evalJs, send }) {
  const results = {};

  const recorder = await installFetchRecorder(send);
  await evalJs(`(async () => { await new Promise(r => { const t = setInterval(() => { if (document.querySelector('tbody tr')) { clearInterval(t); r(); } }, 150); setTimeout(r, 8000); }); })()`);

  results.before = await evalJs(`(() => {
    const c = window.__captured.find(x => x.method === 'GET' && x.url.includes('/api/v1/admin/works'));
    const list = Array.isArray(c?.json) ? c.json : [];
    const w = list.find(x => x.slug === 'sample-work');
    return w ? { id: w.id, sortOrder: w.sortOrder, links: w.links } : null;
  })()`);

  await evalJs(`(() => {
    const row = [...document.querySelectorAll('tbody tr')].find(tr => tr.textContent.includes('示例作品'));
    [...row.querySelectorAll('button')].find(b => b.textContent.trim() === '编辑').click();
  })()`);
  await sleep(400);
  await evalJs(`[...document.querySelectorAll('dialog.modal button')].find(b => b.textContent.trim() === '保存修改')?.click()`);
  await sleep(900);
  results.putResponse = await evalJs(`(() => {
    const c = [...window.__captured].reverse().find(x => x.method === 'PUT' && x.url.includes('/works/'));
    return c?.json ? { id: c.json.id, sortOrder: c.json.sortOrder, links: c.json.links } : null;
  })()`);
  results.preserved =
    results.putResponse?.id === results.before?.id &&
    results.putResponse?.sortOrder === results.before?.sortOrder &&
    JSON.stringify(results.putResponse?.links) === JSON.stringify(results.before?.links);

  await recorder.remove();
  return results;
}
