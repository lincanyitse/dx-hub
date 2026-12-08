import { Link, useParams } from "react-router";

import { loadJson } from "~/lib/content-api";
import { buildMeta } from "~/lib/seo";

import styles from "~/styles/home.module.css";

type PostItem = { slug: string; title: string; category: { slug: string } | null; tags: { slug: string }[] };

export function meta() {
  return buildMeta("博客", "按分类或标签浏览。", "/blog");
}

export async function clientLoader() {
  return { data: await loadJson<{ items: PostItem[] }>("/api/v1/public/posts") };
}

export default function BlogGroup({ loaderData }: { loaderData: { data: { items: PostItem[] } | null } }) {
  const params = useParams();
  const items = (loaderData.data?.items ?? []).filter((item) => {
    if (params.slug && item.category?.slug === params.slug) return true;
    return item.tags?.some((tag) => tag.slug === params.slug);
  });
  return (
    <main className={styles.page}>
      <h1>{params.slug}</h1>
      <ul>{items.map((item) => <li key={item.slug}><Link to={`/blog/${item.slug}`}>{item.title}</Link></li>)}</ul>
    </main>
  );
}
