// Minimal Chrome DevTools Protocol driver (no deps; Node >= 22 for global WebSocket/fetch)
// Usage: node scripts/ui/cdp.mjs <command> [args]
// Commands:
//   shot <url> <outfile> [width] [height] [flags]    - navigate + screenshot; flags: full, dark, light
//   eval <url> <expression>                            - navigate + evaluate JS, print JSON result
//   flow <url> <file.mjs>                              - navigate, run async flow module(api) with send/evalJs/key
//   console <url>                                      - navigate, print console messages + errors
//   dump <url> [outfile]                               - navigate, print page text content (a11y-ish snapshot)
//   list                                               - list open targets
const PORT = process.env.CDP_PORT || 9222;

async function newTab(url) {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  if (!res.ok) throw new Error(`json/new failed: ${res.status}`);
  return res.json();
}

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = (e) => reject(new Error('ws error'));
  });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    } else if (msg.method) {
      events.push(msg);
    }
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
  });
  const targets = [];
  const closeAll = async () => {
    for (const targetId of targets.splice(0)) {
      try {
        await send('Target.closeTarget', { targetId });
      } catch {
        // 目标可能已关闭，忽略。
      }
    }
    try {
      ws.close();
    } catch {
      // 已断开，忽略。
    }
  };
  return { ws, send, events, targets, closeAll };
}

async function navigateAndWait(client, url, { width = 1440, height = 900, flags = '' } = {}) {
  const target = await newTab('about:blank');
  const { send, ws, events } = client;
  const { sessionId } = await send('Target.attachToTarget', { targetId: target.id, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 }, sessionId);
  if (flags.includes('dark') || flags.includes('light')) {
    const theme = flags.includes('dark') ? 'dark' : 'light';
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `try{localStorage.setItem('dxhub-theme','${theme}')}catch(e){}`,
    }, sessionId);
  }
  await send('Page.navigate', { url }, sessionId);
  // wait for load event
  await new Promise((resolve) => {
    const t = setTimeout(resolve, 15000);
    const check = setInterval(() => {
      if (events.some((e) => e.method === 'Page.loadEventFired' && e.sessionId === sessionId)) {
        clearTimeout(t); clearInterval(check); resolve();
      }
    }, 50);
  });
  // let network/fonts settle (dev servers are slow first paint)
  await new Promise((r) => setTimeout(r, 2500));
  client.targets.push(target.id);
  return { sessionId, targetId: target.id, ws };
}

async function screenshot(sessionId, send, outfile, fullPage) {
  let clip;
  if (fullPage) {
    // 先滚动一遍，触发懒加载与最终布局，再取整页高度
    await send('Runtime.evaluate', {
      expression: `(async () => {
        const h = document.documentElement.scrollHeight;
        for (let y = 0; y < h; y += 700) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); }
        window.scrollTo(0, 0);
      })()`,
      awaitPromise: true,
    }, sessionId);
    const { result } = await send('Runtime.evaluate', {
      expression: `JSON.stringify({w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight})`,
      returnByValue: true,
    }, sessionId);
    const { w, h } = JSON.parse(result.value);
    clip = { x: 0, y: 0, width: w, height: Math.min(h, 16000), scale: 1 };
  }
  const data = await send('Page.captureScreenshot', clip
    ? { format: 'png', clip, captureBeyondViewport: true }
    : { format: 'png' }, sessionId);
  const { writeFileSync } = await import('node:fs');
  writeFileSync(outfile, Buffer.from(data.data, 'base64'));
  console.log(`saved ${outfile}`);
}

const [cmd, url, arg3, ...rest] = process.argv.slice(2);
// shot 剩余参数：数字依次是 width、height，其余都是 flags（full / dark / light）
const nums = [];
const flagsArr = [];
for (const a of rest) {
  if (/^\d+$/.test(a)) nums.push(Number(a));
  else flagsArr.push(a);
}
const flagStr = flagsArr.join(' ');
const { pathToFileURL } = await import('node:url');

async function connectBrowser() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
  return connect((await res.json()).webSocketDebuggerUrl);
}

let activeClient;
try {
  if (cmd === 'list') {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    console.log(JSON.stringify(await res.json(), null, 2));
  } else if (cmd === 'clearcookies') {
    const client = (activeClient = await connectBrowser());
    const target = await newTab('about:blank');
    client.targets.push(target.id);
    const { sessionId } = await client.send('Target.attachToTarget', { targetId: target.id, flatten: true });
    await client.send('Network.enable', {}, sessionId);
    await client.send('Network.clearBrowserCookies', {}, sessionId);
    console.log('cookies cleared');
    await client.closeAll();
  } else if (cmd === 'shot') {
    const client = (activeClient = await connectBrowser());
    const { sessionId, targetId } = await navigateAndWait(client, url, { width: nums[0] || 1440, height: nums[1] || 900, flags: flagStr });
    await screenshot(sessionId, client.send, arg3, flagStr.includes('full'));
    await client.closeAll();
  } else if (cmd === 'flow') {
    const client = (activeClient = await connectBrowser());
    const { sessionId, targetId } = await navigateAndWait(client, url);
    const mod = await import(pathToFileURL(arg3).href);
    const api = {
      send: (method, params = {}) => client.send(method, params, sessionId),
      evalJs: async (expression) => {
        const { result, exceptionDetails } = await client.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
        if (exceptionDetails) {
          throw new Error(exceptionDetails.exception?.description ?? JSON.stringify(exceptionDetails));
        }
        return result.value;
      },
      key: async (key, code, windowsVirtualKeyCode) => {
        for (const type of ['keyDown', 'keyUp']) {
          // cancelable 必须显式给 true：默认 false 时连 dialog cancel 都不可取消，Esc 关窗拦不住
          await client.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, cancelable: true }, sessionId);
        }
      },
      shot: async (outfile, fullPage = false) => {
        await screenshot(sessionId, client.send, outfile, fullPage);
        return outfile;
      },
    };
    const out = await mod.default(api);
    console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 2));
    await client.closeAll();
  } else if (cmd === 'eval') {
    const client = (activeClient = await connectBrowser());
    const { sessionId, targetId } = await navigateAndWait(client, url);
    const { result } = await client.send('Runtime.evaluate', { expression: arg3, returnByValue: true, awaitPromise: true }, sessionId);
    console.log(result.value === undefined ? JSON.stringify(result) : JSON.stringify(result.value, null, 2));
    await client.closeAll();
  } else if (cmd === 'dump') {
    const client = (activeClient = await connectBrowser());
    const { sessionId, targetId } = await navigateAndWait(client, url);
    const { result } = await client.send('Runtime.evaluate', {
      expression: `document.querySelector('main')?.innerText ?? document.body.innerText`,
      returnByValue: true,
    }, sessionId);
    if (arg3) (await import('node:fs')).writeFileSync(arg3, result.value);
    else console.log(result.value);
    await client.closeAll();
  } else if (cmd === 'console') {
    const client = (activeClient = await connectBrowser());
    const { sessionId, targetId } = await navigateAndWait(client, url);
    const logs = client.events.filter((e) => e.method === 'Runtime.consoleAPICalled' || e.method === 'Runtime.exceptionThrown');
    for (const e of logs) {
      if (e.method === 'Runtime.consoleAPICalled') {
        console.log(`[${e.params.type}]`, e.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      } else {
        console.log('[exception]', JSON.stringify(e.params.exceptionDetails.exception?.description ?? e.params));
      }
    }
    if (!logs.length) console.log('(no console messages)');
    await client.closeAll();
  } else {
    console.error('unknown command', cmd);
    process.exit(1);
  }
  process.exit(0);
} catch (e) {
  if (typeof activeClient !== 'undefined') {
    await activeClient.closeAll();
  }
  console.error('CDP error:', e.message);
  process.exit(1);
}
