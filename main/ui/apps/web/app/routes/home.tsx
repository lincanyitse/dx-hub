import { ApiStatus } from "~/components/api-status";
import { buildMeta } from "~/lib/seo";
import { siteConfig } from "~/site.config";

import styles from "~/styles/home.module.css";

export function meta() {
  return buildMeta(siteConfig.name, siteConfig.description, "/");
}

export default function Home() {
  return (
    <main className={styles.page}>
      <p className={styles.kicker}>个人站点</p>
      <h1>{siteConfig.name}</h1>
      <p className={styles.lead}>{siteConfig.description}</p>
      <ApiStatus />
    </main>
  );
}
