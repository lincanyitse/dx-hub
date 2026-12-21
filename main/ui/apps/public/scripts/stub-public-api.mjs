// 零依赖 public API stub：证明 PUBLIC_API_MODE=http 时页面数据来自真实请求。
// 用法：node scripts/stub-public-api.mjs [port]
// 然后：PUBLIC_API_MODE=http PUBLIC_API_PROXY_TARGET=http://localhost:8787 pnpm dev
import { createServer } from 'node:http'

const PORT = Number(process.argv[2] ?? 8787)

const TAGS = [{ id: 1, slug: 'stub', name: 'STUB 标签', color: '#000000' }]
const CATEGORIES = [{ id: 1, slug: 'stub', name: 'STUB 分类', sort_order: 1 }]

const WORK = {
  id: 9001,
  slug: 'stub-work',
  title: 'STUB 作品标题',
  summary: '来自 stub-public-api 的数据。',
  year: 2026,
  cover_url: null,
  status: 'published',
  sort_order: 1,
  published_at: '2026-01-01T00:00:00Z',
  tags: TAGS,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const WORK_DETAIL = {
  ...WORK,
  body_md: '## STUB 正文\n\n这是 stub 返回的 markdown。',
  cover_url: null,
  role: 'STUB 角色',
  tech_stack: ['STUB'],
  period: '2026',
  external_url: null,
  seo_title: WORK.title,
  seo_description: null,
  prev: null,
  next: null,
}

const POST = {
  id: 9001,
  slug: 'stub-post',
  title: 'STUB 文章标题',
  status: 'published',
  category: CATEGORIES[0],
  tags: TAGS,
  published_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const POST_DETAIL = {
  ...POST,
  body_md: '## STUB 小节\n\n正文。',
  cover_url: null,
  seo_title: POST.title,
  seo_description: null,
  prev: null,
  next: null,
  chapters: [],
}

const RESUME = {
  id: 9001,
  slug: 'stub',
  name: 'STUB 简历',
  full_name: 'STUB 姓名',
  headline: 'STUB 头衔',
  language: 'zh-CN',
  is_default: true,
  is_site_default: true,
  updated_at: '2026-01-01T00:00:00Z',
  email: 'stub@example.com',
  location: 'STUB 城市',
  summary: 'STUB 简历摘要。',
  content: { experiences: [], education: [], skills: ['STUB'] },
  pdf_url: null,
  created_at: '2026-01-01T00:00:00Z',
}

const hits = []

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  })
  res.end(JSON.stringify(body))
}

function page(items) {
  return { items, total: items.length, page: 1, size: 100 }
}

const server = createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`)
  hits.push(`${req.method} ${url.pathname}`)

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    })
    res.end()
    return
  }
  if (req.method === 'GET' && url.pathname === '/__hits') return send(res, 200, hits)
  if (req.method === 'GET' && url.pathname === '/api/public/works') return send(res, 200, page([WORK]))
  if (req.method === 'GET' && url.pathname === '/api/public/works/stub-work') return send(res, 200, WORK_DETAIL)
  if (req.method === 'GET' && url.pathname === '/api/public/posts') return send(res, 200, page([POST]))
  if (req.method === 'GET' && url.pathname === '/api/public/posts/stub-post') return send(res, 200, POST_DETAIL)
  if (req.method === 'GET' && url.pathname === '/api/public/series') return send(res, 200, { items: [] })
  if (req.method === 'GET' && url.pathname === '/api/public/resume') return send(res, 200, RESUME)
  if (req.method === 'GET' && url.pathname === '/api/public/resumes/english') {
    return send(res, 200, { ...RESUME, slug: 'english', name: 'STUB English', is_default: false, is_site_default: false })
  }
  if (req.method === 'GET' && url.pathname === '/api/public/categories') return send(res, 200, page(CATEGORIES))
  if (req.method === 'GET' && url.pathname === '/api/public/tags') return send(res, 200, page(TAGS))
  if (req.method === 'GET' && url.pathname === '/api/public/system-vars') return send(res, 200, { items: [] })
  if (req.method === 'GET' && url.pathname === '/api/public/site-info') return send(res, 200, { site_enabled: true })
  if (req.method === 'GET' && url.pathname === '/api/public/dicts') return send(res, 200, { items: [] })
  if (req.method === 'POST' && url.pathname === '/api/public/inquiries') {
    return send(res, 201, { id: 1, created_at: '2026-01-01T00:00:00Z' })
  }
  if (req.method === 'POST' && url.pathname === '/api/public/pageviews') {
    res.writeHead(204)
    res.end()
    return
  }
  send(res, 404, { detail: 'not found' })
})

server.listen(PORT, () => {
  console.log(`stub public API on http://localhost:${PORT}`)
})
