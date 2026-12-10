import { apiGet } from "~/lib/api.server";
import { buildMeta } from "~/lib/seo";
import { BlogList, PAGE_SIZE, toPageData } from "~/components/blog-list";

import type { Route } from "./+types/blog-page";

export async function loader({ params }: Route.LoaderArgs) {
  const requested = Number(params.page);
  const page = Number.isInteger(requested) && requested >= 2 ? requested : 2;
  const data = await apiGet<{ items: Parameters<typeof toPageData>[0]["items"]; total: number }>(
    `/api/v1/public/posts?page=${page}&pageSize=${PAGE_SIZE}`,
  );
  return { ...toPageData(data), page };
}

export function meta({ params }: Route.MetaArgs) {
  return buildMeta("博客", "文章与笔记。", `/blog/page/${params.page}`);
}

export default function BlogPage({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <h1>博客</h1>
      <BlogList data={loaderData} page={loaderData.page} />
    </>
  );
}
