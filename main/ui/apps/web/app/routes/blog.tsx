import { PostList } from "~/components/post-list";
import { apiGet } from "~/lib/api.server";
import { buildMeta } from "~/lib/seo";
import type { PostSummary } from "~/lib/types";

import type { Route } from "./+types/blog";

export async function loader() {
  const data = await apiGet<{ items: PostSummary[] }>("/api/v1/public/posts");
  return { items: data.items };
}

export function meta() {
  return buildMeta("博客", "文章与笔记。", "/blog");
}

export default function BlogPage({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <h1>博客</h1>
      <PostList posts={loaderData.items} />
    </>
  );
}
