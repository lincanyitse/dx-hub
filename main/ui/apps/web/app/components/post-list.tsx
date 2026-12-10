import { EmptyState, formatDate } from "@dx-hub/ui-kit";
import { Link } from "react-router";

import type { PostSummary } from "~/lib/types";

export function PostList({ posts }: { posts: PostSummary[] }) {
  if (posts.length === 0) {
    return <EmptyState title="还没有文章" description="发布文章后会出现在这里。" compact />;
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
