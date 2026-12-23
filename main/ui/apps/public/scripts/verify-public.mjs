// 零依赖 CDP 验收：node scripts/verify-public.mjs [baseUrl]
// 需要已开启 --remote-debugging-port=9222 的 Chrome；开发服务默认在 http://localhost:4321。
const BASE = (process.argv[2] ?? 'http://localhost:4321').replace(/\/$/, '')
const CDP = process.env.CDP_PORT ?? '9222'

const results = []
let failures = 0

function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  if (!ok) failures += 1
}

async function newPageTarget() {
  const res = await fetch(`http://127.0.0.1:${CDP}/json/new?about:blank`, { method: 'PUT' })
  if (!res.ok) throw new Error(`无法创建标签页：HTTP ${res.status}`)
  return res.json()
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    const pending = new Map()
    let seq = 0
    const consoleErrors = []
    const failedRequests = []
    const pageViewPayloads = []

    ws.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const id = ++seq
            pending.set(id, { res, rej })
            ws.send(JSON.stringify({ id, method, params }))
          })
        },
        consoleErrors,
        failedRequests,
        pageViewPayloads,
        close: () => ws.close(),
      })
    })
    ws.addEventListener('error', () => reject(new Error('CDP websocket error')))
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) rej(new Error(JSON.stringify(msg.error)))
        else res(msg.result)
        return
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(msg.params.exceptionDetails?.text ?? 'exception')
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '))
      }
      if (msg.method === 'Network.loadingFailed' && !msg.params.canceled) {
        failedRequests.push(msg.params.errorText ?? 'loadingFailed')
      }
      if (msg.method === 'Page.loadEventFired') {
        loadWaiter?.()
      }
      if (msg.method === 'Network.requestWillBeSent' && msg.params.request.url.includes('/api/public/pageviews') && msg.params.request.postData) {
        try {
          pageViewPayloads.push(JSON.parse(msg.params.request.postData))
        } catch {
          /* ignore non-JSON beacon */
        }
      }
      if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) {
        // /404/ 自身返回 404、纯静态预览下无后端的浏览上报 404 均为预期行为。
        const url = msg.params.response.url
        if (!url.endsWith('/404/') && !url.includes('/api/public/pageviews')) {
          failedRequests.push(`${msg.params.response.status} ${url}`)
        }
      }
    })
  })
}

async function evaluate(client, expression) {
  const { result, exceptionDetails } = await client.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (exceptionDetails) throw new Error(exceptionDetails.text ?? 'evaluate failed')
  return result.value
}

let loadWaiter = null

async function goto(client, path) {
  client.consoleErrors.length = 0
  client.failedRequests.length = 0
  const loaded = new Promise((resolve) => {
    loadWaiter = resolve
    setTimeout(resolve, 3000)
  })
  await client.send('Page.navigate', { url: BASE + path })
  await loaded
  loadWaiter = null
}

async function main() {
  const target = await newPageTarget()
  const client = await connect(target.webSocketDebuggerUrl)
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Network.enable')
  await client.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }).catch(() => {})
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })

  const templates = [
    ['/', '把能力讲清楚'],
    ['/works/', '作品'],
    ['/works/self-serve-publisher/', '内容团队的自助发布台'],
    ['/blog/', '博客'],
    ['/blog/why-astro/', '为什么我把静态站换成了 Astro'],
    ['/blog/series/frontend-notes/', '前端手记'],
    ['/resume/', '林澈'],
    ['/resumes/english/', 'Che Lin'],
    ['/contact/', '聊聊你的项目'],
    ['/search/', '搜索'],
    ['/404/', '这一页不在架子上'],
  ]

  for (const [path, h1] of templates) {
    await goto(client, path)
    const data = await evaluate(
      client,
      `({
        h1: document.querySelector('h1')?.textContent?.trim() ?? '',
        title: document.title,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        theme: document.documentElement.dataset.theme,
      })`,
    )
    check(`模板 ${path} 可访问`, data.h1.includes(h1) || data.title.includes(h1), `h1=${data.h1}`)
    check(`模板 ${path} 无横向溢出`, !data.overflow)
    check(`${path} 控制台干净`, client.consoleErrors.length === 0 && client.failedRequests.length === 0, [...client.consoleErrors, ...client.failedRequests].join('; '))
  }

  // 列表：草稿必须被排除
  await goto(client, '/works/')
  const works = await evaluate(client, `document.querySelectorAll('[data-filter-list] a[data-tags]').length`)
  check('作品列表 3 条（草稿被排除）', works === 3, `实际 ${works}`)

  await goto(client, '/blog/')
  const posts = await evaluate(client, `document.querySelectorAll('[data-filter-list] a[data-tags]').length`)
  check('博客列表 4 条（草稿被排除）', posts === 4, `实际 ${posts}`)
  const years = await evaluate(client, `[...document.querySelectorAll('[data-filter-list] > li')].map((li) => li.querySelector('span')?.textContent?.trim())`)
  const descending = years.every((y, i) => i === 0 || Number(years[i - 1]) > Number(y))
  check('博客按年份分组且降序', years.length >= 1 && descending, years.join(','))

  // 筛选
  await goto(client, '/works/')
  await evaluate(client, `document.querySelector('[data-filter="astro"]').click()`)
  const astroCount = await evaluate(client, `[...document.querySelectorAll('[data-tags]')].filter((el) => !el.hidden).length`)
  check('作品筛选 astro 命中 1 条', astroCount === 1, `实际 ${astroCount}`)

  await goto(client, '/blog/')
  await evaluate(client, `document.querySelector('[data-filter="engineering"]').click()`)
  const engCount = await evaluate(client, `[...document.querySelectorAll('[data-tags]')].filter((el) => !el.hidden).length`)
  check('博客筛选工程类命中 2 条', engCount === 2, `实际 ${engCount}`)

  await goto(client, '/blog/?tag=typescript')
  await new Promise((r) => setTimeout(r, 200))
  const tagCount = await evaluate(client, `[...document.querySelectorAll('[data-filter-list] [data-tags]')].filter((el) => !el.hidden).length`)
  check('博客 URL ?tag=typescript 预选命中 2 条', tagCount === 2, `实际 ${tagCount}`)

  // 上下篇（阅读正序：左旧右新）
  await goto(client, '/works/self-serve-publisher/')
  const workPager = await evaluate(
    client,
    `({ prev: document.querySelector('[data-prev]')?.getAttribute('href') ?? null, next: document.querySelector('[data-next]')?.getAttribute('href') ?? null })`,
  )
  check('作品首篇 prev 为空', workPager.prev === null, String(workPager.prev))
  check('作品首篇 next = design-system-sketcher', workPager.next === '/works/design-system-sketcher/', String(workPager.next))

  // 作品截图画廊：网格渲染与灯箱切换
  const galleryCount = await evaluate(client, `document.querySelectorAll('.work-gallery__item').length`)
  check('作品详情渲染 2 张截图', galleryCount === 2, String(galleryCount))
  await evaluate(client, `document.querySelector('.work-gallery__item')?.click()`)
  const galleryLb1 = await evaluate(client, `({ open: !!document.querySelector('.lightbox'), counter: document.querySelector('.lightbox__counter')?.textContent })`)
  check('点击截图打开灯箱并显示 1 / 2', galleryLb1.open && galleryLb1.counter === '1 / 2', JSON.stringify(galleryLb1))
  await evaluate(client, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))`)
  const galleryLb2 = await evaluate(
    client,
    `({ counter: document.querySelector('.lightbox__counter')?.textContent, caption: document.querySelector('.lightbox__caption')?.textContent })`,
  )
  check('灯箱右键切换到 2 / 2 并显示说明', galleryLb2.counter === '2 / 2' && Boolean(galleryLb2.caption), JSON.stringify(galleryLb2))
  await evaluate(client, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  check('Esc 关闭截图灯箱', await evaluate(client, `!document.querySelector('.lightbox')`))

  await goto(client, '/blog/why-astro/')
  const postPager = await evaluate(
    client,
    `({
      prev: document.querySelector('[data-prev]')?.getAttribute('href') ?? null,
      next: document.querySelector('[data-next]')?.getAttribute('href') ?? null,
      toc: document.querySelectorAll('nav[aria-label="目录"] a').length,
      jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)['@type']),
      ogType: document.querySelector('meta[property="og:type"]')?.content,
    })`,
  )
  check('最新文章 prev = api-contract-habits', postPager.prev === '/blog/api-contract-habits/', String(postPager.prev))
  check('最新文章 next 为空', postPager.next === null, String(postPager.next))
  check('文章 TOC 有条目', postPager.toc > 0, String(postPager.toc))
  check(
    '文章页 JSON-LD 含 BlogPosting 与 BreadcrumbList',
    postPager.jsonLd.includes('BlogPosting') && postPager.jsonLd.includes('BreadcrumbList'),
    JSON.stringify(postPager.jsonLd),
  )
  check('文章页 og:type=article', postPager.ogType === 'article', String(postPager.ogType))

  // 流量来源归因：UTM 落地后同会话跳转仍携带来源
  await evaluate(client, `sessionStorage.removeItem('dxh.viewed.post.why-astro'); sessionStorage.removeItem('dxh.viewed.post.api-contract-habits')`)
  const beforeViews = client.pageViewPayloads.length
  await goto(client, '/blog/why-astro/?utm_source=xhs')
  await new Promise((r) => setTimeout(r, 150))
  await evaluate(client, `document.querySelector('[data-prev]')?.click()`)
  await new Promise((r) => setTimeout(r, 500))
  const attrViews = client.pageViewPayloads.slice(beforeViews).filter((p) => p.slug === 'why-astro' || p.slug === 'api-contract-habits')
  check('带 utm_source 打开文章时上报渠道', attrViews[0]?.utm_source === 'xhs', JSON.stringify(attrViews[0]))
  check('同会话跳转文章仍携带 utm_source', attrViews.at(-1)?.slug === 'api-contract-habits' && attrViews.at(-1)?.utm_source === 'xhs', JSON.stringify(attrViews.at(-1)))
  check(
    '页面声明 strict-origin-when-cross-origin referrer 策略',
    (await evaluate(client, `document.querySelector('meta[name="referrer"]')?.content`)) === 'strict-origin-when-cross-origin',
  )

  await goto(client, '/')
  const homeLd = await evaluate(client, `[...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)['@type'])`)
  check('首页 JSON-LD 含 WebSite 与 Person', homeLd.includes('WebSite') && homeLd.includes('Person'), JSON.stringify(homeLd))

  // 专栏 / 连载章节
  await goto(client, '/blog/series/frontend-notes/')
  const seriesChapters = await evaluate(client, `[...document.querySelectorAll('[data-series-chapters] a')].map((a) => a.getAttribute('href'))`)
  check(
    '专栏目录按章节正序排列',
    seriesChapters.length === 2 && seriesChapters[0] === '/blog/unocss-tokens/' && seriesChapters[1] === '/blog/api-contract-habits/',
    JSON.stringify(seriesChapters),
  )
  await goto(client, '/blog/unocss-tokens/')
  const chapterNav = await evaluate(
    client,
    `({
      prev: document.querySelector('[data-prev]')?.getAttribute('href') ?? null,
      next: document.querySelector('[data-next]')?.getAttribute('href') ?? null,
      chapters: document.querySelectorAll('.series-chapters ol a').length,
      current: document.querySelector('.series-chapters [aria-current="page"]')?.getAttribute('href'),
    })`,
  )
  check('专栏第 1 章 prev 为空、next 指向第 2 章', chapterNav.prev === null && chapterNav.next === '/blog/api-contract-habits/', JSON.stringify(chapterNav))
  check('文章页展示本专栏目录并高亮当前章', chapterNav.chapters === 2 && chapterNav.current === '/blog/unocss-tokens/', JSON.stringify(chapterNav))

  // 灯箱与代码复制
  await evaluate(client, `document.querySelector('.prose-img-zoomable').click()`)
  const lightboxOpen = await evaluate(client, `!!document.querySelector('.lightbox[role="dialog"]')`)
  check('点击图片打开灯箱', lightboxOpen)
  await evaluate(client, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  const lightboxClosed = await evaluate(client, `!document.querySelector('.lightbox')`)
  check('Esc 关闭灯箱', lightboxClosed)
  const copyBox = await evaluate(
    client,
    `(() => { const r = document.querySelector('.code-copy').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`,
  )
  await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: copyBox.x, y: copyBox.y, button: 'left', clickCount: 1 })
  await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: copyBox.x, y: copyBox.y, button: 'left', clickCount: 1 })
  await new Promise((r) => setTimeout(r, 250))
  const copyLabel = await evaluate(client, `document.querySelector('.code-copy').textContent`)
  check('代码块复制按钮有反馈', copyLabel === '已复制', String(copyLabel))

  // 简历
  await goto(client, '/resumes/english/')
  const altBanner = await evaluate(client, `!!document.querySelector('[role="status"]')?.textContent?.includes('非默认')`)
  check('非默认简历有提示条', altBanner)

  // 联系表单：空提交
  await goto(client, '/contact/')
  const honeypotHidden = await evaluate(client, `(() => { const input = document.querySelector('[name="website"]'); return !!input && input.getClientRects().length === 0 })()`)
  check('联系表单蜜罐字段对访客不可见', honeypotHidden)
  await evaluate(client, `document.querySelector('[data-contact-form]').requestSubmit()`)
  const emptyErrors = await evaluate(client, `[...document.querySelectorAll('[data-error-for]')].filter((el) => !el.hidden).length`)
  check('空提交显示字段错误', emptyErrors >= 3, `实际 ${emptyErrors}`)
  const stillOnPage = await evaluate(client, `location.pathname`)
  check('空提交不跳转', stillOnPage === '/contact/', stillOnPage)

  // 联系表单：合法提交
  await evaluate(
    client,
    `(() => {
      const set = (name, value) => {
        const el = document.querySelector('[name="' + name + '"]')
        el.value = value
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }
      set('name', '测试')
      set('email', 'test@example.com')
      set('message', '想做一个内容站。')
      document.querySelector('[data-contact-form]').requestSubmit()
    })()`,
  )
  await new Promise((r) => setTimeout(r, 900))
  const success = await evaluate(client, `!document.querySelector('[data-form-success]').hidden`)
  check('合法提交显示成功面板', success)
  check('成功提交后停留本页', (await evaluate(client, 'location.pathname')) === '/contact/')

  // 主题：从当前状态翻转，不依赖上次运行留下的 storage
  await goto(client, '/')
  const before = await evaluate(client, `document.documentElement.dataset.theme`)
  const expected = before === 'dark' ? 'light' : 'dark'
  await evaluate(client, `document.querySelector('[data-theme-toggle]').click()`)
  const toggled = await evaluate(client, `document.documentElement.dataset.theme`)
  check(`主题由 ${before} 切换为 ${expected}`, toggled === expected, String(toggled))
  await goto(client, '/')
  const persisted = await evaluate(client, `localStorage.getItem('dxh.ui.theme')`)
  check('主题写入 localStorage', persisted === expected, String(persisted))
  const other = expected === 'dark' ? 'light' : 'dark'
  await goto(client, `/?theme=${other}`)
  const override = await evaluate(client, `({ theme: document.documentElement.dataset.theme, stored: localStorage.getItem('dxh.ui.theme') })`)
  check('?theme= 覆盖但不落库', override.theme === other && override.stored === expected, JSON.stringify(override))

  // 图标、默认 OG 图、RSS 与 Sitemap
  await goto(client, '/')
  const iconHref = await evaluate(client, `document.querySelector('link[rel="icon"]')?.getAttribute('href')`)
  check('favicon 指向品牌 SVG 图标', iconHref === '/favicon.svg', String(iconHref))
  const defaultOg = await evaluate(client, `document.querySelector('meta[property="og:image"]')?.getAttribute('content')`)
  check('无封面页面输出默认 og:image', Boolean(defaultOg && defaultOg.endsWith('/og-default.png')), String(defaultOg))

  for (const [path, marker] of [
    ['/rss.xml', '<rss version="2.0"'],
    ['/sitemap.xml', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'],
  ]) {
    const res = await fetch(BASE + path)
    const text = await res.text()
    check(`${path} 可访问`, res.ok && text.includes(marker), `HTTP ${res.status}`)
  }
  const rssXml = await (await fetch(BASE + '/rss.xml')).text()
  check('RSS 条目包含摘要与 HTML 全文', rssXml.includes('<description>') && rssXml.includes('<content:encoded><![CDATA['))

  // 搜索：输入关键词命中静态索引
  await goto(client, '/search/?q=astro')
  await new Promise((r) => setTimeout(r, 600))
  const searchResults = await evaluate(client, `[...document.querySelectorAll('[data-search-results] a')].map((a) => a.getAttribute('href'))`)
  check('搜索 astro 命中文章/作品', searchResults.length > 0, JSON.stringify(searchResults))
  await goto(client, '/search/?q=__no_such_term__')
  await new Promise((r) => setTimeout(r, 600))
  const searchStatus = await evaluate(client, `document.querySelector('[data-search-status]')?.textContent?.trim() ?? ''`)
  check('无结果时显示提示', searchStatus.includes('没有找到'), searchStatus)

  // 375px 无横向溢出 + 抽屉
  await client.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true })
  for (const path of ['/', '/works/', '/blog/', '/blog/series/frontend-notes/', '/works/self-serve-publisher/', '/blog/why-astro/', '/resume/', '/contact/', '/search/', '/404/']) {
    await goto(client, path)
    const overflow = await evaluate(client, `document.documentElement.scrollWidth > document.documentElement.clientWidth`)
    check(`375px ${path} 无横向溢出`, !overflow)
  }
  await goto(client, '/')
  await evaluate(client, `document.querySelector('[data-nav-toggle]').click()`)
  const navOpen = await evaluate(client, `document.querySelector('[data-mobile-nav]').hasAttribute('data-open')`)
  check('移动端抽屉可打开', navOpen)
  await evaluate(client, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  const navClosed = await evaluate(client, `!document.querySelector('[data-mobile-nav]').hasAttribute('data-open')`)
  check('Esc 关闭抽屉', navClosed)

  // 代码块内部滚动（页面可能没有代码块，有则必须滚动在块内）
  await goto(client, '/blog/unocss-tokens/')
  const pre = await evaluate(client, `(() => { const el = document.querySelector('.prose pre'); return el ? { scroll: getComputedStyle(el).overflowX } : null })()`)
  check('代码块内部横向滚动', pre === null || pre.scroll === 'auto', JSON.stringify(pre))

  client.close()
  await fetch(`http://127.0.0.1:${CDP}/json/close/${target.id}`).catch(() => {})

  const failed = results.filter((r) => !r.ok)
  for (const r of results) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.ok || !r.detail ? '' : ` — ${r.detail}`}`)
  }
  console.log(`\n${results.length - failed.length}/${results.length} 项通过`)
  process.exit(failed.length ? 1 : 0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
