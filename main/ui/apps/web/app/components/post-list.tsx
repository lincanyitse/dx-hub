import { Link } from "react-router";

import type { PostSummary } from "~/lib/types";

/** 发布时间用 ISO 日期的前 10 位，构建环境和浏览器的时区不同也不会出现差异。 */
export function formatDate(iso: string | null): string {
  return iso ? iso.slice(0, 10) : "";
}

export function PostList({ posts }: { posts: PostSummary[] }) {
  if (posts.length === 0) {
    return <p className="meta">还没有文章。</p>;
  }
  return (
    <ul className="post-list">
      {posts.map((post) => (
        <li key={post.slug}>
          <Link to={`/blog/${post.slug}`}>{post.title}</Link>
          <div className="meta">
            {formatDate(post.publishedAt)}
            {post.category ? ` · ${post.category.name}` : ""}
          </div>
          {post.summary ? <div>{post.summary}</div> : null}
        </li>
      ))}
    </ul>
  );
}
