/** 预渲染要生成的内容页路径。由 react-router.config.ts 在构建时调用。 */

/**
 * React Router 要求带 loader 的路由至少有一个预渲染路径。
 * 站点还没有内容时，用这个占位 slug 保证构建通过；页面会显示「不存在」并带 noindex。
 */
export const EMPTY_SLUG = "_none";

type Slugged = { slug: string };
type PostListItem = Slugged & { category: Slugged | null; tags: Slugged[] };

async function getJson<T>(base: string, path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${base}${path}`);
  } catch (error) {
    throw new Error(`无法连接 API ${base}：${(error as Error).message}`, { cause: error });
  }
  if (!response.ok) {
    throw new Error(`构建失败：${path} 返回 ${response.status}`);
  }
  return (await response.json()) as T;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function orPlaceholder(slugs: string[]): string[] {
  return slugs.length > 0 ? slugs : [EMPTY_SLUG];
}

export function buildContentPaths(works: Slugged[], posts: PostListItem[], postPageCount = 1): string[] {
  const categories = unique(posts.flatMap((post) => (post.category ? [post.category.slug] : [])));
  const tags = unique(posts.flatMap((post) => post.tags.map((tag) => tag.slug)));
  const pages = Array.from({ length: Math.max(0, postPageCount - 1) }, (_, index) => `/blog/page/${index + 2}`);
  return [
    ...orPlaceholder(works.map((work) => work.slug)).map((slug) => `/works/${slug}`),
    ...orPlaceholder(posts.map((post) => post.slug)).map((slug) => `/blog/${slug}`),
    ...orPlaceholder(categories).map((slug) => `/blog/category/${slug}`),
    ...orPlaceholder(tags).map((slug) => `/blog/tag/${slug}`),
    ...pages,
  ];
}

/** 分页枚举的上限：超过说明数据异常，构建时直接失败而不是无限翻页。 */
const MAX_PAGES = 200;

export async function collectContentPaths(base: string): Promise<string[]> {
  const works = await getJson<{ items: Slugged[] }>(base, "/api/v1/public/works?pageSize=100");
  const first = await getJson<{ items: PostListItem[]; total: number; pageSize: number }>(
    base,
    "/api/v1/public/posts?pageSize=100",
  );
  const pageSize = first.pageSize || 100;
  const pageCount = Math.max(1, Math.ceil(first.total / pageSize));
  if (pageCount > MAX_PAGES) {
    throw new Error(`文章分页数异常：${pageCount} 页超过上限 ${MAX_PAGES}，请检查列表接口的 total/pageSize`);
  }

  const posts = [...first.items];
  for (let page = 2; page <= pageCount; page += 1) {
    const next = await getJson<{ items: PostListItem[] }>(base, `/api/v1/public/posts?page=${page}&pageSize=${pageSize}`);
    posts.push(...next.items);
  }
  console.info(`[prerender] 抓取 ${pageCount} 页、${posts.length} 篇文章、${works.items.length} 个作品`);
  return buildContentPaths(works.items, posts, pageCount);
}
