import { Link } from "react-router";

import { PostList } from "~/components/post-list";
import { apiGet } from "~/lib/api.server";
import { EMPTY_SLUG } from "~/lib/prerender-paths";
import { buildMeta } from "~/lib/seo";
import type { PostSummary } from "~/lib/types";

import type { Route } from "./+types/blog-tag";

export async function loader({ params }: Route.LoaderArgs) {
  const data = await apiGet<{ items: PostSummary[] }>("/api/v1/public/posts");
  const items = data.items.filter((post) => post.tags.some((tag) => tag.slug === params.slug));
  const name = items[0]?.tags.find((tag) => tag.slug === params.slug)?.name ?? null;
  return { items, name };
}

export function meta({ loaderData, params }: Route.MetaArgs) {
  const path = `/blog/tag/${params.slug}`;
  if (!loaderData.name) {
    return buildMeta("标签不存在", "没有这个标签。", path, { noindex: params.slug === EMPTY_SLUG });
  }
  return buildMeta(`标签：${loaderData.name}`, `带有标签「${loaderData.name}」的文章。`, path);
}

export default function BlogTagPage({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <p className="meta">
        <Link to="/blog">博客</Link>
      </p>
      <h1>{loaderData.name ? `标签：${loaderData.name}` : "标签不存在"}</h1>
      <PostList posts={loaderData.items} />
    </>
  );
}
