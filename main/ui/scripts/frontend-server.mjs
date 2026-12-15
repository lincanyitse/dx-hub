// 前端容器入口：公开站静态文件 + 管理后台静态文件 + /api 代理 + 站点构建器。
// 环境变量：SITE_OUT_DIR（公开站产物目录，默认 /srv/site）、ADMIN_DIR（后台产物目录，默认 /srv/admin）、
// API_BASE_URL（默认 http://api:8000）、SITE_URL、PUBLIC_PORT（默认 8080）、ADMIN_PORT（默认 8081）、
// BUILDER_PORT（默认 8790）、BUILDER_INTERVAL_MINUTES（默认 0 关闭，定时由 API 调度）、BUILDER_TOKEN。
import { execFile } from 'node:child_process'
import { createReadStream, statSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

const SITE_DIR = resolve(process.env.SITE_OUT_DIR ?? '/srv/site')
const ADMIN_DIR = resolve(process.env.ADMIN_DIR ?? '/srv/admin')
const API_BASE_URL = process.env.API_BASE_URL ?? 'http://api:8000'
const SITE_URL = process.env.SITE_URL ?? 'http://localhost:8080'
const PUBLIC_PORT = Number(process.env.PUBLIC_PORT ?? '8080')
const ADMIN_PORT = Number(process.env.ADMIN_PORT ?? '8081')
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

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end(text)
}

function resolveInside(base, rel) {
  const target = resolve(base, '.' + sep + rel.replace(/^\/+/, ''))
  if (target !== base && !target.startsWith(base + sep)) return null
  return target
}

function writeFile(res, file, status, immutable) {
  const headers = { 'Content-Type': contentType(file), 'Content-Length': String(statSync(file).size) }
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

function serveAdmin(urlPath, res) {
  const decoded = decodePath(urlPath, res)
  if (decoded === null) return
  if (decoded === '/admin') {
    res.writeHead(302, { Location: '/admin/' })
    res.end()
    return
  }
  const rel = decoded.slice('/admin/'.length)
  if (rel === '' || rel.endsWith('/')) {
    if (trySend(res, ADMIN_DIR, rel + 'index.html')) return
    return sendText(res, 404, 'not found')
  }
  if (trySend(res, ADMIN_DIR, rel, { immutable: rel.startsWith('assets/') })) return
  // 带扩展名的资源缺失就是 404；其余路径回退 SPA 入口。
  if (rel.includes('.')) return sendText(res, 404, 'not found')
  if (trySend(res, ADMIN_DIR, 'index.html')) return
  sendText(res, 404, 'not found')
}

function proxyApi(req, res) {
  const target = new URL(API_BASE_URL)
  const upstream = httpRequest(
    {
      hostname: target.hostname,
      port: target.port || 80,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: target.host },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers)
      upstreamRes.pipe(res)
    },
  )
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ detail: 'api unreachable' }))
  })
  req.pipe(upstream)
}

function makeHandler({ adminEntry }) {
  return (req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost')
    if (pathname === '/api' || pathname.startsWith('/api/') || pathname === '/uploads' || pathname.startsWith('/uploads/')) {
      return proxyApi(req, res)
    }
    if (pathname === '/' && adminEntry) {
      res.writeHead(302, { Location: '/admin/' })
      res.end()
      return
    }
    if (pathname === '/admin' || pathname.startsWith('/admin/')) return serveAdmin(pathname, res)
    servePublic(pathname, res)
  }
}

createServer(makeHandler({ adminEntry: false })).listen(PUBLIC_PORT, () => {
  console.log(`[frontend] public listening on ${PUBLIC_PORT} (site=${SITE_DIR})`)
})
createServer(makeHandler({ adminEntry: true })).listen(ADMIN_PORT, () => {
  console.log(`[frontend] admin listening on ${ADMIN_PORT} (admin=${ADMIN_DIR})`)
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
        PUBLIC_API_BASE_URL: API_BASE_URL,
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
  if (req.method === 'GET' && req.url === '/status') return send(200, status)
  if (req.method === 'POST' && req.url === '/rebuild') {
    if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { detail: 'unauthorized' })
    if (status.building) return send(409, { detail: 'build already running' })
    void build()
    return send(202, status)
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

// 启动时先构建一次，确保首次部署不是 mock 产物。
void build()
