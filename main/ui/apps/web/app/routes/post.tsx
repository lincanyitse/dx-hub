import { renderMarkdown } from "@dx-hub/markdown";
import { Link } from "react-router";

import { formatDate } from "~/components/post-list";
import { apiGetOrNull } from "~/lib/api.server";
import { buildMeta } from "~/lib/seo";
import type { PostDetail } from "~/lib/types";

import type { Route } from "./+types/post";

export async function loader({ params }: Route.LoaderArgs) {
  const post = await apiGetOrNull<PostDetail>(`/api/v1/public/posts/${params.slug}`);
  if (!post) {
    return { post: null, html: "", toc: [], readingMinutes: 0 };
  }
  const rendered = await renderMarkdown(post.bodyMd);
  return { post, html: rendered.html, toc: rendered.toc, readingMinutes: rendered.readingMinutes };
}

export function meta({ loaderData, params }: Route.MetaArgs) {
  const path = `/blog/${params.slug}`;
  if (!loaderData.post) {
    return buildMeta("文章不存在", "请求的文章不存在。", path, { noindex: true });
  }
  return buildMeta(
    loaderData.post.title,
    loaderData.post.metaDescription || loaderData.post.summary,
    path,
    { type: "article" },
  );
}

export default function PostPage({ loaderData }: Route.ComponentProps) {
  const { post, html, toc, readingMinutes } = loaderData;
  if (!post) {
    return (
      <section>
        <h1>文章不存在</h1>
        <p>
          <Link to="/blog">返回博客</Link>
        </p>
      </section>
    );
  }
  return (
    <article>
      <p className="meta">
        <Link to="/blog">博客</Link>
      </p>
      <h1>{post.title}</h1>
      <p className="meta">
        {formatDate(post.publishedAt)}
        {post.category ? ` · ${post.category.name}` : ""} · 阅读约 {readingMinutes} 分钟
      </p>
      {toc.length > 1 ? (
        <nav className="toc" aria-label="目录">
          {toc.map((item) => (
            <a key={item.id} href={`#${item.id}`} data-depth={item.depth}>
              {item.text}
            </a>
          ))}
        </nav>
      ) : null}
      <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
      {post.tags.length > 0 ? (
        <ul className="chips" style={{ marginTop: "2rem" }}>
          {post.tags.map((tag) => (
            <li key={tag.slug} className="chip">
              <Link to={`/blog/tag/${tag.slug}`}>{tag.name}</Link>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
