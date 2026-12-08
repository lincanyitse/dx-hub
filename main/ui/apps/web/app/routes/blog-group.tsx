import { Link } from "react-router";

import { PostList } from "~/components/post-list";
import { apiGet } from "~/lib/api.server";
import { EMPTY_SLUG } from "~/lib/prerender-paths";
import { buildMeta } from "~/lib/seo";
import type { PostSummary } from "~/lib/types";

import type { Route } from "./+types/blog-group";

export async function loader({ params }: Route.LoaderArgs) {
  const data = await apiGet<{ items: PostSummary[] }>("/api/v1/public/posts");
  const items = data.items.filter((post) => post.category?.slug === params.slug);
  const name = items[0]?.category?.name ?? null;
  return { items, name };
}

export function meta({ loaderData, params }: Route.MetaArgs) {
  const path = `/blog/category/${params.slug}`;
  if (!loaderData.name) {
    return buildMeta("分类不存在", "没有这个分类。", path, { noindex: params.slug === EMPTY_SLUG });
  }
  return buildMeta(`分类：${loaderData.name}`, `分类「${loaderData.name}」下的文章。`, path);
}

export default function BlogCategoryPage({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <p className="meta">
        <Link to="/blog">博客</Link>
      </p>
      <h1>{loaderData.name ? `分类：${loaderData.name}` : "分类不存在"}</h1>
      <PostList posts={loaderData.items} />
    </>
  );
}
