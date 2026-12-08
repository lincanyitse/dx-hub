import { renderMarkdown } from "@dx-hub/markdown";

import { loadJson } from "~/lib/content-api";
import { buildMeta } from "~/lib/seo";

import styles from "~/styles/home.module.css";

type Post = { title: string; summary: string; bodyMd: string; metaDescription: string };

export async function clientLoader({ params }: { params: { slug?: string } }) {
  const post = await loadJson<Post>(`/api/v1/public/posts/${params.slug}`);
  const rendered = post ? await renderMarkdown(post.bodyMd) : null;
  return { post, rendered };
}

export function meta({ loaderData }: { loaderData: { post: Post | null } }) {
  return buildMeta(loaderData.post?.title ?? "文章", loaderData.post?.metaDescription ?? "文章", "/blog");
}

export default function PostPage({
  loaderData,
}: {
  loaderData: { post: Post | null; rendered: { html: string; readingMinutes: number; toc: { text: string; id: string }[] } | null };
}) {
  if (!loaderData.post || !loaderData.rendered) return <main className={styles.page}><h1>文章</h1></main>;
  return (
    <main className={styles.page}>
      <h1>{loaderData.post.title}</h1>
      <p>阅读约 {loaderData.rendered.readingMinutes} 分钟</p>
      <nav>{loaderData.rendered.toc.map((item) => <a key={item.id} href={`#${item.id}`}>{item.text}</a>)}</nav>
      <article dangerouslySetInnerHTML={{ __html: loaderData.rendered.html }} />
    </main>
  );
}
