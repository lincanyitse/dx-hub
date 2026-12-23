// 前端容器入口：公开站静态文件（/）+ 管理后台（ADMIN_PATH，默认 /admin/）+ /api、/uploads 转发 + 站点构建器。
// 环境变量：PORT（监听端口，默认 80）、ADMIN_PATH（管理后台入口路径，默认 /admin/）、
// SITE_OUT_DIR（公开站产物目录，默认 /srv/site）、ADMIN_DIR（后台产物目录，默认 /srv/admin）、
// API_UPSTREAM（转发上游，默认 http://api:8000）、SITE_URL、BUILDER_PORT（默认 8790）、
// BUILDER_INTERVAL_MINUTES（默认 0 关闭，定时由 API 调度）、BUILDER_TOKEN。
import { execFile } from 'node:child_process'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

const SITE_DIR = resolve(process.env.SITE_OUT_DIR ?? '/srv/site')
const ADMIN_DIR = resolve(process.env.ADMIN_DIR ?? '/srv/admin')
const API_UPSTREAM = process.env.API_UPSTREAM ?? process.env.API_BASE_URL ?? 'http://api:8000'
const SITE_URL = process.env.SITE_URL ?? 'http://localhost:8080'
const PORT = Number(process.env.PORT ?? '80')

/** 管理后台入口路径：规范成以 / 开头和结尾的形式（如 /admin/、/console/）。 */
function normalizeAdminPath(raw) {
  const trimmed = (raw ?? '/admin/').trim()
  const withLead = trimmed.startsWith('/') ? trimmed : '/' + trimmed
  return withLead.endsWith('/') ? withLead : withLead + '/'
}
const ADMIN_PATH = normalizeAdminPath(process.env.ADMIN_PATH)
const BUILDER_PORT = Number(process.env.BUILDER_PORT ?? '8790')
const INTERVAL_MS = Number(process.env.BUILDER_INTERVAL_MINUTES ?? '0') * 60_000
const TOKEN = process.env.BUILDER_TOKEN ?? ''

// Astro 输出在容器文件系统内，构建完成后再 rsync 进站点卷（避免跨设备 rename）。
const LOCAL_DIST = 'apps/public/dist'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.md': 'text/markdown; charset=utf-8',
}

function contentType(file) {
  return MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'
}

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' })
  res.end(text)
}

function resolveInside(base, rel) {
  const target = resolve(base, '.' + sep + rel.replace(/^\/+/, ''))
  if (target !== base && !target.startsWith(base + sep)) return null
  return target
}

function writeFile(res, file, status, immutable) {
  const type = contentType(file)
  const headers = { 'Content-Type': type, 'Content-Length': String(statSync(file).size), 'X-Content-Type-Options': 'nosniff' }
  if (type.startsWith('text/html')) headers['Content-Security-Policy'] = CSP
  if (immutable) headers['Cache-Control'] = 'public, max-age=31536000, immutable'
  res.writeHead(status, headers)
  createReadStream(file).pipe(res)
}

/** 文件存在且是普通文件时发送；返回是否已发送。 */
function trySend(res, base, rel, { immutable = false, status = 200 } = {}) {
  const file = resolveInside(base, rel)
  if (!file) return false
  let stat
  try {
    stat = statSync(file)
  } catch {
    return false
  }
  if (!stat.isFile()) return false
  writeFile(res, file, status, immutable)
  return true
}

function statOrNull(file) {
  try {
    return statSync(file)
  } catch {
    return null
  }
}

function decodePath(urlPath, res) {
  let decoded
  try {
    decoded = decodeURIComponent(urlPath)
  } catch {
    sendText(res, 400, 'bad request')
    return null
  }
  if (decoded.includes('\0')) {
    sendText(res, 400, 'bad request')
    return null
  }
  return decoded
}

function servePublic(urlPath, res) {
  const decoded = decodePath(urlPath, res)
  if (decoded === null) return

  if (decoded.endsWith('/')) {
    if (trySend(res, SITE_DIR, decoded + 'index.html')) return
  } else {
    const file = resolveInside(SITE_DIR, decoded)
    const stat = file ? statOrNull(file) : null
    if (stat?.isFile()) {
      writeFile(res, file, 200, decoded.startsWith('/_astro/'))
      return
    }
    if (stat?.isDirectory()) {
      res.writeHead(301, { Location: urlPath + '/' })
      res.end()
      return
    }
  }
  if (trySend(res, SITE_DIR, '404.html', { status: 404 })) return
  sendText(res, 404, 'not found')
}

// 入口 index.html 按运行时的 ADMIN_PATH 改写 <base href>，使后台可挂载在任意路径。
const adminIndexTemplate = readFileSync(join(ADMIN_DIR, 'index.html'), 'utf8')
const adminIndex = adminIndexTemplate.replace(/<base\s+href="[^"]*"\s*\/?>/i, `<base href="${ADMIN_PATH}" />`)
const ADMIN_INDEX_HEADERS = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': CSP }

function sendAdminIndex(res) {
  res.writeHead(200, ADMIN_INDEX_HEADERS)
  res.end(adminIndex)
}

function serveAdmin(urlPath, res) {
  const decoded = decodePath(urlPath, res)
  if (decoded === null) return
  const prefix = ADMIN_PATH.slice(0, -1) // 如 /admin
  if (decoded === prefix) {
    res.writeHead(302, { Location: ADMIN_PATH })
    res.end()
    return
  }
  const rel = decoded.slice(ADMIN_PATH.length)
  if (rel === '' || rel.endsWith('/')) {
    if (rel === '' || rel === 'index.html') return sendAdminIndex(res)
    if (trySend(res, ADMIN_DIR, rel + 'index.html')) return
    return sendText(res, 404, 'not found')
  }
  if (trySend(res, ADMIN_DIR, rel, { immutable: rel.startsWith('assets/') })) return
  // 带扩展名的资源缺失就是 404；其余路径回退 SPA 入口。
  if (rel.includes('.')) return sendText(res, 404, 'not found')
  sendAdminIndex(res)
}

function isPrivateOrLoopback(ip) {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip
  if (v4.includes('.')) {
    const parts = v4.split('.').map(Number)
    if (parts.length !== 4 || parts.some((n) => Number.isInteger(n) === false || n < 0 || n > 255)) return false
    const [a, b] = parts
    return a === 0 || a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
  }
  const lower = ip.toLowerCase()
  return lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')
}

function resolveClientIp(req) {
  const rawPeer = req.socket.remoteAddress || ''
  const peer = rawPeer.startsWith('::ffff:') ? rawPeer.slice(7) : rawPeer
  const rawXff = req.headers['x-forwarded-for']
  const xff = typeof rawXff === 'string' ? rawXff : Array.isArray(rawXff) ? rawXff[0] : ''
  const first = (xff || '').split(',', 1)[0].trim()
  // 对端是内网/回环反向代理（Traefik / Nginx）时才信任它带来的 XFF；公网直连忽略外部伪造头。
  if (first && isPrivateOrLoopback(peer)) return first
  return peer || 'unknown'
}

function proxyApi(req, res) {
  const target = new URL(API_UPSTREAM)
  const upstream = httpRequest(
    {
      hostname: target.hostname,
      port: target.port || 80,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: target.host, 'x-forwarded-for': resolveClientIp(req) },
    },
    (upstreamRes) => {
      const headers = { ...upstreamRes.headers, 'x-content-type-options': 'nosniff' }
      res.writeHead(upstreamRes.statusCode ?? 502, headers)
      upstreamRes.pipe(res)
    },
  )
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ detail: 'api unreachable' }))
  })
  req.pipe(upstream)
}

let siteEnabled = process.env.PUBLIC_SITE_ENABLED === 'true'
let lastSiteCheckAt = 0

async function refreshSiteEnabled(force = false) {
  if (!force && Date.now() - lastSiteCheckAt < 5000) return siteEnabled
  lastSiteCheckAt = Date.now()
  try {
    const res = await fetch(`${API_UPSTREAM}/api/public/site-info`, { signal: AbortSignal.timeout(3000) })
    if (res.ok) {
      const data = await res.json()
      const wasEnabled = siteEnabled
      siteEnabled = Boolean(data.site_enabled)
      // 在后台或初始化页刚开启公开站且尚未构建过时，自动触发首次构建。
      if (siteEnabled && !wasEnabled && !status.building && status.last_built_at === null) void build()
    } else if (res.status === 404) {
      // 兼容尚未提供 /site-info 的旧后端。
      siteEnabled = true
    }
  } catch {
    // API 暂未就绪时保持当前状态；有历史产物则照常提供。
    if (!status.last_built_at && !siteEnabled) siteEnabled = process.env.PUBLIC_SITE_ENABLED !== 'false'
  }
  return siteEnabled
}

function sendSiteDisabled(res) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
  res.end(
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>站点尚未开放</title></head>' +
      `<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:80vh;margin:0;color:#333"><main style="text-align:center"><h1>站点尚未开放</h1><p>公开站当前未启用，请前往 <a href="${ADMIN_PATH}">管理后台</a> 开启。</p></main></body></html>`,
  )
}

createServer((req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost')
  if (pathname === '/api' || pathname.startsWith('/api/') || pathname === '/uploads' || pathname.startsWith('/uploads/')) {
    return proxyApi(req, res)
  }
  if (pathname === ADMIN_PATH || pathname === ADMIN_PATH.slice(0, -1) || pathname.startsWith(ADMIN_PATH)) {
    return serveAdmin(pathname, res)
  }
  if (!siteEnabled) return sendSiteDisabled(res)
  servePublic(pathname, res)
}).listen(PORT, () => {
  console.log(`[frontend] listening on ${PORT} (site=${SITE_DIR}, admin=${ADMIN_PATH} -> ${ADMIN_DIR}, upstream=${API_UPSTREAM})`)
})

// ---- 站点构建器 ---------------------------------------------------------

const status = {
  enabled: true,
  building: false,
  last_built_at: null,
  last_result: null,
  last_error: null,
  next_scheduled_at: null,
}

async function build() {
  if (status.building) return
  status.building = true
  const started = Date.now()
  try {
    await run('pnpm', ['--filter', '@dx-hub/public', 'build'], {
      env: {
        ...process.env,
        PUBLIC_API_MODE: 'http',
        // 浏览器端同源请求 /api（由本容器转发）；SSG 构建期直连内部上游。
        PUBLIC_API_BASE_URL: '',
        PUBLIC_API_SSR_BASE_URL: API_UPSTREAM,
        PUBLIC_SITE_URL: SITE_URL,
      },
      timeout: 5 * 60 * 1000,
    })
    await run('rsync', ['-a', '--delete', `${LOCAL_DIST}/`, `${SITE_DIR}/`])
    status.last_result = 'success'
    status.last_error = null
    console.log(`[frontend] rebuilt in ${Date.now() - started}ms`)
  } catch (err) {
    status.last_result = 'failed'
    status.last_error = String(err?.stderr || err?.message || err).slice(0, 2000)
    console.error('[frontend] build failed:', status.last_error)
  } finally {
    status.building = false
    status.last_built_at = new Date().toISOString()
  }
}

async function schedule() {
  for (;;) {
    status.next_scheduled_at = new Date(Date.now() + INTERVAL_MS).toISOString()
    await new Promise((r) => setTimeout(r, INTERVAL_MS))
    await build()
  }
}

createServer((req, res) => {
  const send = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (req.method === 'GET' && req.url === '/status') {
    void refreshSiteEnabled().then(() => send(200, { ...status, enabled: siteEnabled }))
    return
  }
  if (req.method === 'POST' && req.url === '/rebuild') {
    if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { detail: 'unauthorized' })
    if (status.building) return send(409, { detail: 'build already running' })
    void (async () => {
      if (await refreshSiteEnabled(true)) await build()
    })()
    return send(202, { ...status, enabled: siteEnabled })
  }
  send(404, { detail: 'not found' })
}).listen(BUILDER_PORT, () => {
  console.log(`[frontend] builder listening on ${BUILDER_PORT}, interval=${INTERVAL_MS / 60_000}m`)
  if (INTERVAL_MS > 0) {
    void schedule()
  } else {
    console.log('[frontend] scheduled builds disabled (API scheduler owns timing)')
  }
})

// 启动时若公开站已启用则构建一次，确保首次部署不是 mock 产物；未启用则提供占位页。
void refreshSiteEnabled().then((enabled) => {
  if (enabled) void build()
})
