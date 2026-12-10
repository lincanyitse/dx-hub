import { apiGet } from "~/lib/api.server";
import { buildMeta } from "~/lib/seo";
import { BlogList, PAGE_SIZE, toPageData } from "~/components/blog-list";

import type { Route } from "./+types/blog";

export async function loader() {
  const data = await apiGet<{ items: Parameters<typeof toPageData>[0]["items"]; total: number }>(
    `/api/v1/public/posts?pageSize=${PAGE_SIZE}`,
  );
  return toPageData(data);
}

export function meta() {
  return buildMeta("博客", "文章与笔记。", "/blog");
}

export default function BlogPage({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <h1>博客</h1>
      <BlogList data={loaderData} page={1} />
    </>
  );
}
