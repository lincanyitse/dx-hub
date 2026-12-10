import { renderMarkdown } from "@dx-hub/markdown";
import { Breadcrumbs, ChipList, EmptyState } from "@dx-hub/ui-kit";
import { Link } from "react-router";

import { apiGetOrNull } from "~/lib/api.server";
import { buildMeta } from "~/lib/seo";
import type { WorkDetail } from "~/lib/types";

import type { Route } from "./+types/work";

export async function loader({ params }: Route.LoaderArgs) {
  const work = await apiGetOrNull<WorkDetail>(`/api/v1/public/works/${params.slug}`);
  if (!work) {
    return { work: null, processHtml: "", resultHtml: "" };
  }
  const [process, result] = await Promise.all([
    renderMarkdown(work.processMd),
    renderMarkdown(work.resultMd),
  ]);
  return { work, processHtml: process.html, resultHtml: result.html };
}

export function meta({ loaderData, params }: Route.MetaArgs) {
  const path = `/works/${params.slug}`;
  if (!loaderData.work) {
    return buildMeta("作品不存在", "请求的作品不存在。", path, { noindex: true });
  }
  return buildMeta(
    loaderData.work.title,
    loaderData.work.metaDescription || loaderData.work.summary,
    path,
    { type: "article" },
  );
}

export default function WorkPage({ loaderData }: Route.ComponentProps) {
  const { work, processHtml, resultHtml } = loaderData;
  if (!work) {
    return (
      <EmptyState
        title="作品不存在"
        description="这个地址没有对应的作品，可能已经下线。"
        action={
          <Link className="button" to="/works">
            返回作品列表
          </Link>
        }
      />
    );
  }
  return (
    <article>
      <Breadcrumbs items={[{ label: "作品", href: "/works" }, { label: work.title }]} linkAs={Link} />
      <h1>{work.title}</h1>
      <p className="lead">{work.summary}</p>
      {work.role ? <p className="meta">我的角色：{work.role}</p> : null}
      {work.tags.length > 0 ? (
        <ChipList items={work.tags.map((tag) => ({ key: tag.slug, label: tag.name }))} />
      ) : null}
      {processHtml ? (
        <>
          <h2>过程</h2>
          <div className="prose" dangerouslySetInnerHTML={{ __html: processHtml }} />
        </>
      ) : null}
      {resultHtml ? (
        <>
          <h2>成果</h2>
          <div className="prose" dangerouslySetInnerHTML={{ __html: resultHtml }} />
        </>
      ) : null}
      {work.links.length > 0 ? (
        <>
          <h2>相关链接</h2>
          <ul className="plain-list">
            {work.links.map((link) => (
              <li key={link.url}>
                <a href={link.url} rel="noopener noreferrer" target="_blank">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </article>
  );
}
