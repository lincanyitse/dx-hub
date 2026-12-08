// 简历页纯表单化验证：经历编辑（清空 summary 保存成功、sortOrder 不变）、技能编辑回填、教育编辑。
// 同样用注入 fetch 记录层拿鉴权后的响应。
import { installFetchRecorder, sleep } from "./_helpers.mjs";

export default async function flow({ evalJs, shot, send }) {
  const results = {};

  const recorder = await installFetchRecorder(send);
  await evalJs(`(async () => { await new Promise(r => { const t = setInterval(() => { if (document.querySelectorAll('.panel').length >= 4) { clearInterval(t); r(); } }, 150); setTimeout(r, 8000); }); })()`);

  // ---- 1. 经历：编辑回填 → 清空说明 → 保存 → 2xx、summary 为空、sortOrder 不变 ----
  results.expBefore = await evalJs(`(() => {
    const c = window.__captured.find(x => x.method === 'GET' && x.url.includes('/api/v1/admin/experiences'));
    const list = Array.isArray(c?.json) ? c.json : [];
    const e = list[0];
    return e ? { id: e.id, company: e.company, sortOrder: e.sortOrder } : null;
  })()`);
  await evalJs(`(() => {
    const panel = [...document.querySelectorAll('.panel')].find(p => p.querySelector('h2')?.textContent === '工作经历');
    window.__expPanel = panel;
    [...panel.querySelectorAll('button')].find(b => b.textContent.trim() === '编辑')?.click();
  })()`);
  await sleep(300);
  results.expFormPrefilled = await evalJs(`(() => {
    const panel = window.__expPanel;
    const inputs = [...panel.querySelectorAll('form input')];
    return { title: inputs[0]?.value, company: inputs[1]?.value, hasSummaryLabel: panel.querySelector('form').innerText.includes('说明') };
  })()`);
  await shot('var/shots/f-resume-exp-editing.png');
  await evalJs(`(() => {
    const panel = window.__expPanel;
    const summaryInput = [...panel.querySelectorAll('form label')].find(l => l.textContent.includes('说明'))?.querySelector('input');
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    set.call(summaryInput, '');
    summaryInput.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await evalJs(`[...window.__expPanel.querySelectorAll('form button')].find(b => b.textContent.trim() === '保存修改')?.click()`);
  await sleep(900);
  results.expSave = await evalJs(`(() => {
    const c = [...window.__captured].reverse().find(x => x.method === 'PUT' && x.url.includes('/experiences/'));
    return c ? { status: c.status, summary: c.json?.summary, sortOrder: c.json?.sortOrder } : null;
  })()`);
  results.expSortOrderKept = results.expSave?.sortOrder === results.expBefore?.sortOrder;

  // ---- 2. 技能：编辑回填 → 改分组 → 保存 → 恢复 ----
  await evalJs(`(() => {
    const panel = [...document.querySelectorAll('.panel')].find(p => p.querySelector('h2')?.textContent === '技能');
    window.__skillPanel = panel;
    [...panel.querySelectorAll('button')].find(b => b.textContent.trim() === '编辑')?.click();
  })()`);
  await sleep(300);
  results.skillFormPrefilled = await evalJs(`(() => {
    const panel = window.__skillPanel;
    const inputs = [...panel.querySelectorAll('form input')];
    return { name: inputs[0]?.value, group: inputs[1]?.value, button: [...panel.querySelectorAll('form button')].find(b => b.textContent.includes('保存'))?.textContent.trim() };
  })()`);
  results.skillBefore = await evalJs(`(() => {
    const c = window.__captured.find(x => x.method === 'GET' && x.url.includes('/api/v1/admin/skills'));
    const list = Array.isArray(c?.json) ? c.json : [];
    const s = list[0];
    return s ? { id: s.id, name: s.name, groupName: s.groupName, sortOrder: s.sortOrder } : null;
  })()`);
  await evalJs(`(() => {
    const panel = window.__skillPanel;
    const groupInput = [...panel.querySelectorAll('form input')][1];
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    set.call(groupInput, (groupInput.value || '') + '-cdp');
    groupInput.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await evalJs(`[...window.__skillPanel.querySelectorAll('form button')].find(b => b.textContent.trim() === '保存修改')?.click()`);
  await sleep(900);
  results.skillSave = await evalJs(`(() => {
    const c = [...window.__captured].reverse().find(x => x.method === 'PUT' && x.url.includes('/skills/'));
    return c ? { status: c.status, groupName: c.json?.groupName, sortOrder: c.json?.sortOrder } : null;
  })()`);
  // 恢复分组
  await evalJs(`(() => {
    const panel = window.__skillPanel;
    [...panel.querySelectorAll('button')].find(b => b.textContent.trim() === '编辑')?.click();
  })()`);
  await sleep(300);
  await evalJs(`(() => {
    const panel = window.__skillPanel;
    const groupInput = [...panel.querySelectorAll('form input')][1];
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    set.call(groupInput, ${JSON.stringify(results.skillBefore?.groupName ?? "")});
    groupInput.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await evalJs(`[...window.__skillPanel.querySelectorAll('form button')].find(b => b.textContent.trim() === '保存修改')?.click()`);
  await sleep(900);
  results.skillRestored = await evalJs(`(() => {
    const c = [...window.__captured].reverse().find(x => x.method === 'PUT' && x.url.includes('/skills/'));
    return c?.json ? c.json.groupName === ${JSON.stringify(results.skillBefore?.groupName ?? "")} : false;
  })()`);

  // ---- 3. 教育：编辑回填 + 保存 + 恢复说明字段 ----
  results.eduBefore = await evalJs(`(() => {
    const c = window.__captured.find(x => x.method === 'GET' && x.url.includes('/api/v1/admin/educations'));
    const list = Array.isArray(c?.json) ? c.json : [];
    const e = list[0];
    return e ? { id: e.id, school: e.school, sortOrder: e.sortOrder } : null;
  })()`);
  await evalJs(`(() => {
    const panel = [...document.querySelectorAll('.panel')].find(p => p.querySelector('h2')?.textContent === '教育背景');
    window.__eduPanel = panel;
    [...panel.querySelectorAll('button')].find(b => b.textContent.trim() === '编辑')?.click();
  })()`);
  await sleep(300);
  await evalJs(`[...window.__eduPanel.querySelectorAll('form button')].find(b => b.textContent.trim() === '保存修改')?.click()`);
  await sleep(900);
  results.eduSave = await evalJs(`(() => {
    const c = [...window.__captured].reverse().find(x => x.method === 'PUT' && x.url.includes('/educations/'));
    return c ? { status: c.status, school: c.json?.school, sortOrder: c.json?.sortOrder } : null;
  })()`);
  results.eduSortOrderKept = results.eduSave?.sortOrder === results.eduBefore?.sortOrder;

  await recorder.remove();
  return results;
}
