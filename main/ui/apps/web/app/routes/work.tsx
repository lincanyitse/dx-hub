import { loadJson } from "~/lib/content-api";
import { buildMeta } from "~/lib/seo";

import styles from "~/styles/home.module.css";

type Work = { title: string; summary: string; role: string; processMd: string; resultMd: string; metaDescription: string };

export async function clientLoader({ params }: { params: { slug?: string } }) {
  return { work: await loadJson<Work>(`/api/v1/public/works/${params.slug}`) };
}

export function meta({ loaderData }: { loaderData: { work: Work | null } }) {
  return buildMeta(loaderData.work?.title ?? "作品", loaderData.work?.metaDescription ?? "作品详情", "/works");
}

export default function WorkPage({ loaderData }: { loaderData: { work: Work | null } }) {
  const work = loaderData.work;
  if (!work) return <main className={styles.page}><h1>作品</h1></main>;
  return (
    <main className={styles.page}>
      <h1>{work.title}</h1>
      <p>{work.summary}</p>
      <p>{work.role}</p>
      <pre>{work.processMd}</pre>
      <pre>{work.resultMd}</pre>
    </main>
  );
}
