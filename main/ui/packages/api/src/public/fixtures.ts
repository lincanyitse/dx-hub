// Public detail fixtures: the full bodies the mockups only had for the first item.
// Shapes mirror GET /api/public/works/{slug} and /api/public/posts/{slug}.
import { post1 } from '../mock/fixtures/post.1'
import { postsList } from '../mock/fixtures/posts.list'
import { work1 } from '../mock/fixtures/work.1'
import { worksList } from '../mock/fixtures/works.list'
import type { PublicPostDetail, PublicWorkDetail } from '../types'

const published = worksList.items.filter((w) => w.status === 'published')
const workIndex = new Map(published.map((w, i) => [w.slug, i]))

function neighbor(index: number, dir: -1 | 1) {
  const w = published[index + dir]
  return w ? { slug: w.slug, title: w.title } : null
}

function workDetail(slug: string, body?: string): PublicWorkDetail {
  const index = workIndex.get(slug)
  if (index === undefined) throw new Error(`fixture missing: ${slug}`)
  const summary = published[index]
  const same = work1.slug === slug ? work1 : null
  return {
    ...summary,
    body_md: body ?? same?.body_md ?? null,
    cover_url: same?.cover_url ?? summary.cover_url ?? null,
    role: same?.role ?? '独立开发',
    tech_stack: same?.tech_stack ?? summary.tags.map((t) => t.name),
    gallery: same?.gallery ?? [],
    period: same?.period ?? `${summary.year ?? ''} 年`,
    external_url: same?.external_url ?? null,
    seo_title: same?.seo_title ?? summary.title,
    seo_description: same?.seo_description ?? summary.summary,
    prev: neighbor(index, -1),
    next: neighbor(index, 1),
  }
}

export const workSelfServe = workDetail('self-serve-publisher')

export const workDesignSketcher = workDetail(
  'design-system-sketcher',
  `## 背景

设计团队在 Figma 里画完稿子，开发还要再手工把颜色和间距抄成 token。两边的值过几周就会对不上。

## 过程

我做的是一款低保真画布：设计师用矩形和文字摆出页面骨架，工具从这些块里直接读出 spacing 与颜色，导出成 design token 文件。

- 画布读取节点的间距与填充，归一化成 4px 基准的刻度
- 导出 JSON 与 CSS 变量两种格式
- 与组件库的 token 名做一次映射，避免命名漂移

## 成果

接入后，两个团队的颜色与间距不一致问题从每周出现降到几乎没有，新页面的 token 定义时间从半天缩短到十几分钟。`,
)

export const workAstroTheme = workDetail(
  'astro-theme-plugin',
  `## 背景

用 Astro 做内容站时，排版细节每次都要重写一遍：标题节奏、行宽、引用样式、代码块配色。

## 过程

我把这套编辑风格的排版抽成插件，主题只暴露几个开关：

- 字号阶梯与行高
- 正文列宽（ch 单位）
- 强调色与代码块主题

插件本身不引入运行时依赖，全部在构建期生成 CSS。

## 成果

三个站点复用同一套排版，改主题只需要改几行配置。`,
)

// ---- posts ---------------------------------------------------------------

// 阅读正序：较早发布的在左（prev），较晚发布的在右（next）；专栏文章按 series_order 正序。
const publishedPosts = postsList.items
  .filter((p) => p.status === 'published')
  .slice()
  .sort((a, b) => (a.published_at ?? '').localeCompare(b.published_at ?? '') || a.id - b.id)

function chapterSort(a: (typeof publishedPosts)[number], b: (typeof publishedPosts)[number]) {
  return (a.series_order ?? 2147483647) - (b.series_order ?? 2147483647) || (a.published_at ?? '').localeCompare(b.published_at ?? '') || a.id - b.id
}

function postDetail(slug: string, body: string): PublicPostDetail {
  const summary = publishedPosts.find((p) => p.slug === slug)
  if (!summary) throw new Error(`post fixture missing: ${slug}`)
  const siblings = summary.series_id ? publishedPosts.filter((p) => p.series_id === summary.series_id).sort(chapterSort) : publishedPosts
  const index = siblings.findIndex((p) => p.slug === slug)
  const prev = siblings[index - 1]
  const next = siblings[index + 1]
  return {
    ...summary,
    body_md: post1.slug === slug ? post1.body_md : body,
    cover_url: null,
    seo_title: summary.title,
    seo_description: null,
    prev: prev ? { slug: prev.slug, title: prev.title } : null,
    next: next ? { slug: next.slug, title: next.title } : null,
    chapters: summary.series_id ? siblings.map((p) => ({ slug: p.slug, title: p.title })) : [],
  }
}

export const postWhyAstro = postDetail('why-astro', '')

export const postApiContract = postDetail(
  'api-contract-habits',
  `## 先写契约再写实现

接口一旦被前端依赖，改动成本就上去了。我的习惯是先把 OpenAPI 写出来，前后端各自按它实现。

## 三个小习惯

- 列表接口统一返回 \`{ items, total, page, size }\`，前端分页逻辑只写一次
- 错误体统一用 \`detail\`，校验错误用 FastAPI 的 422 结构
- 契约进版本库，改接口先改 YAML，再改两端

## 收益

联调时几乎没有"字段名对不上"这类问题，前端可以先用 mock 跑起来。`,
)

export const postFreelance = postDetail(
  'freelance-year-one',
  `## 报价

第一年报低了两次。后来我改成按周报价：先拆出交付物，再估算周数，最后乘上周费率。

## 排期

- 留出至少 20% 的缓冲
- 同时最多接两个项目
- 每周固定一天不排会议，用来处理积压

## 复盘

真正的风险不是工作量估少了，而是需求在中途变了却没重新报价。`,
)

export const postUnocssTokens = postDetail(
  'unocss-tokens',
  `## 为什么要重写

原来的样式表里有大量重复的颜色和间距字面量。改成设计令牌后，主题切换只需要改一处。

## 做法

\`\`\`ts
export default defineConfig({
  theme: {
    colors: {
      paper: 'var(--c-paper)',
      ink: 'var(--c-ink)',
      accent: 'var(--c-accent)',
    },
  },
})
\`\`\`

颜色走 CSS 变量，明暗主题靠变量翻转，工具类不用改。

![设计令牌变量示意图](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGNQTX5NEmIY1TCqYfhqAAB2SXMQ7mVTQgAAAABJRU5ErkJggg==)

## 结果

样式文件体积降了一半，改主题从逐页搜索替换变成改三个变量。`,
)

export const publicWorkDetails = [workSelfServe, workDesignSketcher, workAstroTheme]
export const publicPostDetails = [postWhyAstro, postApiContract, postFreelance, postUnocssTokens]
