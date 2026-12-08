import { Link, useSearchParams } from "react-router";

import { loadJson } from "~/lib/content-api";
import { buildMeta } from "~/lib/seo";

import styles from "~/styles/home.module.css";

type WorkItem = { slug: string; title: string; summary: string; tags: { slug: string; name: string }[] };

export function meta() {
  return buildMeta("作品", "精选项目与合作成果。", "/works");
}

export async function clientLoader() {
  return { data: await loadJson<{ items: WorkItem[] }>("/api/v1/public/works") };
}

export default function WorksPage({ loaderData }: { loaderData: { data: { items: WorkItem[] } | null } }) {
  const [params, setParams] = useSearchParams();
  const tag = params.get("tag");
  const items = (loaderData.data?.items ?? []).filter((item) => !tag || item.tags.some((itemTag) => itemTag.slug === tag));
  return (
    <main className={styles.page}>
      <h1>作品</h1>
      <ul>
        {items.map((item) => (
          <li key={item.slug}>
            <Link to={`/works/${item.slug}`}>{item.title}</Link>
            <p>{item.summary}</p>
            {item.tags.map((itemTag) => (
              <button key={itemTag.slug} type="button" onClick={() => setParams({ tag: itemTag.slug })}>
                {itemTag.name}
              </button>
            ))}
          </li>
        ))}
      </ul>
    </main>
  );
}
