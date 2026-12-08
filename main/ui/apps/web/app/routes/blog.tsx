import { Link } from "react-router";

import { loadJson } from "~/lib/content-api";
import { buildMeta } from "~/lib/seo";

import styles from "~/styles/home.module.css";

type PostItem = { slug: string; title: string; summary: string };

export function meta() {
  return buildMeta("博客", "文章与笔记。", "/blog");
}

export async function clientLoader() {
  return { data: await loadJson<{ items: PostItem[] }>("/api/v1/public/posts") };
}

export default function BlogPage({ loaderData }: { loaderData: { data: { items: PostItem[] } | null } }) {
  return (
    <main className={styles.page}>
      <h1>博客</h1>
      <ul>
        {(loaderData.data?.items ?? []).map((item) => (
          <li key={item.slug}><Link to={`/blog/${item.slug}`}>{item.title}</Link><p>{item.summary}</p></li>
        ))}
      </ul>
    </main>
  );
}
