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

export function buildContentPaths(works: Slugged[], posts: PostListItem[]): string[] {
  const categories = unique(posts.flatMap((post) => (post.category ? [post.category.slug] : [])));
  const tags = unique(posts.flatMap((post) => post.tags.map((tag) => tag.slug)));
  return [
    ...orPlaceholder(works.map((work) => work.slug)).map((slug) => `/works/${slug}`),
    ...orPlaceholder(posts.map((post) => post.slug)).map((slug) => `/blog/${slug}`),
    ...orPlaceholder(categories).map((slug) => `/blog/category/${slug}`),
    ...orPlaceholder(tags).map((slug) => `/blog/tag/${slug}`),
  ];
}

export async function collectContentPaths(base: string): Promise<string[]> {
  const works = await getJson<{ items: Slugged[] }>(base, "/api/v1/public/works");
  const posts = await getJson<{ items: PostListItem[] }>(base, "/api/v1/public/posts");
  return buildContentPaths(works.items, posts.items);
}
