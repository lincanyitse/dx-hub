import { Link, useSearchParams } from "react-router";

import { apiGet } from "~/lib/api.server";
import { buildMeta } from "~/lib/seo";
import type { WorkSummary } from "~/lib/types";

import type { Route } from "./+types/works";

export async function loader() {
  const data = await apiGet<{ items: WorkSummary[] }>("/api/v1/public/works");
  return { items: data.items };
}

export function meta() {
  return buildMeta("作品", "精选项目与合作成果。", "/works");
}

export default function WorksPage({ loaderData }: Route.ComponentProps) {
  const [params, setParams] = useSearchParams();
  const activeTag = params.get("tag");
  const tags = new Map<string, string>();
  for (const item of loaderData.items) {
    for (const tag of item.tags) {
      tags.set(tag.slug, tag.name);
    }
  }
  const items = loaderData.items.filter(
    (item) => !activeTag || item.tags.some((tag) => tag.slug === activeTag),
  );

  return (
    <>
      <h1>作品</h1>
      {tags.size > 0 ? (
        <ul className="chips" aria-label="按标签筛选">
          <li>
            <button
              type="button"
              className="chip"
              aria-pressed={!activeTag}
              onClick={() => setParams({})}
            >
              全部
            </button>
          </li>
          {[...tags].map(([slug, name]) => (
            <li key={slug}>
              <button
                type="button"
                className="chip"
                aria-pressed={activeTag === slug}
                onClick={() => setParams({ tag: slug })}
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {items.length === 0 ? (
        <p className="meta">还没有作品。</p>
      ) : (
        <ul className="cards" style={{ marginTop: "1rem" }}>
          {items.map((item) => (
            <li key={item.slug} className="card">
              <h3>
                <Link to={`/works/${item.slug}`}>{item.title}</Link>
              </h3>
              <p>{item.summary}</p>
              <ul className="chips">
                {item.tags.map((tag) => (
                  <li key={tag.slug} className="chip">
                    {tag.name}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
