import { Card, CardGrid, ChipButton, ChipList, EmptyState } from "@dx-hub/ui-kit";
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
        <ul className="chip-list" aria-label="按标签筛选">
          <li>
            <ChipButton pressed={!activeTag} onClick={() => setParams({})}>
              全部
            </ChipButton>
          </li>
          {[...tags].map(([slug, name]) => (
            <li key={slug}>
              <ChipButton pressed={activeTag === slug} onClick={() => setParams({ tag: slug })}>
                {name}
              </ChipButton>
            </li>
          ))}
        </ul>
      ) : null}

      {items.length === 0 ? (
        <EmptyState title="还没有作品" description="发布作品后，这里会按标签筛选展示。" />
      ) : (
        <CardGrid className="section-gap">
          {items.map((item) => (
            <li key={item.slug}>
              <Card interactive>
                <h3 className="card-title">
                  <Link to={`/works/${item.slug}`}>{item.title}</Link>
                </h3>
                <p>{item.summary}</p>
                <ChipList items={item.tags.map((tag) => ({ key: tag.slug, label: tag.name }))} />
              </Card>
            </li>
          ))}
        </CardGrid>
      )}
    </>
  );
}
