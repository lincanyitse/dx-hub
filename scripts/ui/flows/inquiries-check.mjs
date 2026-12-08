// 询盘页验证：保存按钮脏检查、状态过滤按钮组。
export default async function flow({ evalJs, shot }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const results = {};

  await evalJs(
    `(async () => { await new Promise(r => { const t = setInterval(() => { if (document.querySelector('.stack-list .card')) { clearInterval(t); r(); } }, 150); setTimeout(r, 8000); }); })()`,
  );

  // 1. 初始未修改 → 保存禁用
  results.saveDisabledInitially = await evalJs(`(() => {
    const card = document.querySelector('.stack-list .card');
    const btn = [...card.querySelectorAll('button')].find(b => b.textContent.trim() === '保存');
    return btn.disabled;
  })()`);

  // 2. 改状态 → 保存可用
  await evalJs(`(() => {
    const card = document.querySelector('.stack-list .card');
    const select = card.querySelector('select');
    select.value = 'following';
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await sleep(300);
  results.saveEnabledAfterChange = await evalJs(`(() => {
    const card = document.querySelector('.stack-list .card');
    const btn = [...card.querySelectorAll('button')].find(b => b.textContent.trim() === '保存');
    return !btn.disabled;
  })()`);
  // 不保存，直接还原选择，避免改数据
  await evalJs(`(() => {
    const card = document.querySelector('.stack-list .card');
    const select = card.querySelector('select');
    select.value = 'new';
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);

  // 3. 过滤按钮组：全部 → 新
  results.tabsAll = await evalJs(`(() => {
    const tabs = [...document.querySelectorAll('.filter-tabs .chip')];
    return { count: tabs.length, pressed: tabs.find(t => t.getAttribute('aria-pressed') === 'true')?.textContent.trim() };
  })()`);
  await evalJs(`[...document.querySelectorAll('.filter-tabs .chip')].find(t => t.textContent.trim() === '新')?.click()`);
  await sleep(400);
  results.tabsAfterFilter = await evalJs(`(() => {
    const pressed = [...document.querySelectorAll('.filter-tabs .chip')].find(t => t.getAttribute('aria-pressed') === 'true')?.textContent.trim();
    const cards = [...document.querySelectorAll('.stack-list .card')];
    const allNew = cards.every(c => c.querySelector('.badge')?.textContent.trim() === '新');
    return { pressed, cardCount: cards.length, allNew };
  })()`);
  await shot('var/shots/f-inquiries-tabs.png', true);

  return results;
}
