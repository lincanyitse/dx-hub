import { renderMarkdown } from "@dx-hub/markdown";
import { BackToTop, Breadcrumbs, Chip, EmptyState, formatDate } from "@dx-hub/ui-kit";
import { useEffect, useState } from "react";
import { Link } from "react-router";

import { apiGetOrNull } from "~/lib/api.server";
import { buildMeta } from "~/lib/seo";
import { pickActiveHeading } from "~/lib/toc-active";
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
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (toc.length === 0) {
      return;
    }
    // 标题元素只查一次；滚动时只读位置，并用 rAF 合并到每帧一次。
    const elements = toc
      .map((item) => {
        const element = document.getElementById(item.id);
        return element ? { id: item.id, element } : null;
      })
      .filter((item): item is { id: string; element: HTMLElement } => item !== null);

    let frame = 0;
    function measure() {
      frame = 0;
      const line = 120;
      const headings = elements.map(({ id, element }) => ({ id, top: element.getBoundingClientRect().top }));
      setActiveId(pickActiveHeading(headings, line));
    }
    function onScroll() {
      if (frame === 0) {
        frame = window.requestAnimationFrame(measure);
      }
    }
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame !== 0) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, [toc]);

  if (!post) {
    return (
      <EmptyState
        title="文章不存在"
        description="这个地址没有对应的文章，可能已经下线。"
        action={
          <Link className="button" to="/blog">
            返回博客
          </Link>
        }
      />
    );
  }
  return (
    <article>
      <Breadcrumbs items={[{ label: "博客", href: "/blog" }, { label: post.title }]} linkAs={Link} />
      <h1>{post.title}</h1>
      <p className="meta">
        {formatDate(post.publishedAt)}
        {post.category ? ` · ${post.category.name}` : ""} · 阅读约 {readingMinutes} 分钟
      </p>
      <div className={toc.length > 1 ? "post-layout" : undefined}>
        {toc.length > 1 ? (
          <nav className="toc toc-sticky" aria-label="目录">
            {toc.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                data-depth={item.depth}
                aria-current={activeId === item.id ? "location" : undefined}
              >
                {item.text}
              </a>
            ))}
          </nav>
        ) : null}
        <div>
          <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
          {post.tags.length > 0 ? (
            <ul className="chip-list post-tags" aria-label="文章标签">
              {post.tags.map((tag) => (
                <li key={tag.slug}>
                  <Chip href={`/blog/tag/${tag.slug}`}>{tag.name}</Chip>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <BackToTop />
    </article>
  );
}
