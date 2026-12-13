// 公开站构建器：定时重建 + 手动触发，产物写入挂载的站点目录。
// 环境变量：SITE_OUT_DIR（必填）、API_BASE_URL、SITE_URL、
// BUILDER_INTERVAL_MINUTES（默认 10，0 关闭定时）、BUILDER_PORT（默认 8790）、
// BUILDER_TOKEN（手动触发密钥，与 API 共享）。
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { promisify } from 'node:util'

const run = promisify(execFile)

const OUT_DIR = process.env.SITE_OUT_DIR
const API_BASE_URL = process.env.API_BASE_URL ?? 'http://api:8000'
const SITE_URL = process.env.SITE_URL ?? 'http://localhost:8080'
const INTERVAL_MS = Number(process.env.BUILDER_INTERVAL_MINUTES ?? '10') * 60_000
const PORT = Number(process.env.BUILDER_PORT ?? '8790')
const TOKEN = process.env.BUILDER_TOKEN ?? ''

// Astro 输出必须在构建目录所在的文件系统内（跨卷 rename 会 EXDEV），
// 构建完成后再同步进挂载卷。
const LOCAL_DIST = 'apps/public/dist'

if (!OUT_DIR) throw new Error('SITE_OUT_DIR is required')

// 与 API 的 SiteBuildStatus 同形，直接作为 /status 响应。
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
    // --delete 同时清掉已删除页面的残留。
    await run('rsync', ['-a', '--delete', `${LOCAL_DIST}/`, `${OUT_DIR}/`])
    status.last_result = 'success'
    status.last_error = null
    console.log(`[builder] rebuilt in ${Date.now() - started}ms`)
  } catch (err) {
    status.last_result = 'failed'
    status.last_error = String(err?.stderr ?? err?.message ?? err).slice(0, 2000)
    console.error('[builder] build failed:', status.last_error)
  } finally {
    status.building = false
    status.last_built_at = new Date().toISOString()
  }
}

const server = createServer((req, res) => {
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
})

server.listen(PORT, () => {
  console.log(`[builder] listening on ${PORT}, out=${OUT_DIR}, interval=${INTERVAL_MS / 60_000}m`)
  if (INTERVAL_MS > 0) {
    void schedule()
  } else {
    console.log('[builder] scheduled builds disabled')
  }
})

async function schedule() {
  for (;;) {
    status.next_scheduled_at = new Date(Date.now() + INTERVAL_MS).toISOString()
    await new Promise((r) => setTimeout(r, INTERVAL_MS))
    await build()
  }
}

// 启动时先构建一次，确保首次部署不是 mock 产物。
void build()
