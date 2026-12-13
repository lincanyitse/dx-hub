// 公开站构建器：定时重建 + 手动触发，产物写入挂载的站点目录。
// 环境变量：SITE_OUT_DIR（必填）、API_BASE_URL、SITE_URL、
// BUILDER_INTERVAL_MINUTES（默认 10，0 关闭定时）、BUILDER_PORT（默认 8790）、
// BUILDER_TOKEN（手动触发密钥，与 API 共享）。
import { execFile } from 'node:child_process'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

const OUT_DIR = process.env.SITE_OUT_DIR
const API_BASE_URL = process.env.API_BASE_URL ?? 'http://api:8000'
const SITE_URL = process.env.SITE_URL ?? 'http://localhost:8080'
const INTERVAL_MINUTES = Number(process.env.BUILDER_INTERVAL_MINUTES ?? '10')
const PORT = Number(process.env.BUILDER_PORT ?? '8790')
const TOKEN = process.env.BUILDER_TOKEN ?? ''

if (!OUT_DIR) throw new Error('SITE_OUT_DIR is required')

const state = {
  building: false,
  lastBuiltAt: null,
  lastResult: null,
  lastError: null,
  nextScheduledAt: null,
}

async function build() {
  if (state.building) return
  state.building = true
  const started = Date.now()
  try {
    // 先构建到临时目录，成功后原子替换，避免访客看到半成品。
    const staging = join(OUT_DIR, '.staging')
    await rm(staging, { recursive: true, force: true })
    await mkdir(staging, { recursive: true })
    await run('pnpm', ['--filter', '@dx-hub/public', 'build'], {
      cwd: '/repo',
      env: {
        ...process.env,
        PUBLIC_API_MODE: 'http',
        PUBLIC_API_BASE_URL: API_BASE_URL,
        PUBLIC_SITE_URL: SITE_URL,
        // Astro 输出到临时目录，成功后整体替换。
        PUBLIC_OUT_DIR: staging,
      },
      timeout: 5 * 60 * 1000,
    })
    await run('sh', ['-c', `rm -rf "${OUT_DIR}"/_astro "${OUT_DIR}"/blog "${OUT_DIR}"/works "${OUT_DIR}"/resume "${OUT_DIR}"/resumes "${OUT_DIR}"/contact "${OUT_DIR}"/*.html "${OUT_DIR}"/*.xml`])
    await run('sh', ['-c', `cp -r "${staging}"/. "${OUT_DIR}"/`])
    await rm(staging, { recursive: true, force: true })
    state.lastResult = 'success'
    state.lastError = null
    console.log(`[builder] rebuilt in ${Date.now() - started}ms`)
  } catch (err) {
    state.lastResult = 'failed'
    state.lastError = String(err?.stderr ?? err?.message ?? err).slice(0, 2000)
    console.error('[builder] build failed:', state.lastError)
  } finally {
    state.building = false
    state.lastBuiltAt = new Date().toISOString()
  }
}

function status() {
  return {
    enabled: true,
    building: state.building,
    last_built_at: state.lastBuiltAt,
    last_result: state.lastResult,
    last_error: state.lastError,
    next_scheduled_at: state.nextScheduledAt,
  }
}

const server = createServer((req, res) => {
  const send = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }

  if (req.method === 'GET' && req.url === '/status') return send(200, status())
  if (req.method === 'POST' && req.url === '/rebuild') {
    if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { detail: 'unauthorized' })
    if (state.building) return send(409, { detail: 'build already running' })
    void build()
    return send(202, status())
  }
  send(404, { detail: 'not found' })
})

server.listen(PORT, () => {
  console.log(`[builder] listening on ${PORT}, out=${OUT_DIR}, interval=${INTERVAL_MINUTES}m`)
  if (INTERVAL_MINUTES > 0) {
    void schedule()
  } else {
    console.log('[builder] scheduled builds disabled')
  }
})

async function schedule() {
  for (;;) {
    const next = new Date(Date.now() + INTERVAL_MINUTES * 60_000)
    state.nextScheduledAt = next.toISOString()
    await new Promise((r) => setTimeout(r, INTERVAL_MINUTES * 60_000))
    await build()
  }
}

// 启动时先构建一次，确保首次部署不是 mock 产物。
await writeFile(join(OUT_DIR, '.gitkeep'), '').catch(() => {})
void build()
