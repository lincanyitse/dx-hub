import { Link } from "react-router";

import { buildMeta } from "~/lib/seo";

import styles from "~/styles/home.module.css";

export function meta() {
  return buildMeta("页面不存在", "请求的页面不存在。", "/404");
}

export default function NotFound() {
  return (
    <main className={styles.page}>
      <h1>页面不存在</h1>
      <p className={styles.lead}>这个地址没有对应的页面。</p>
      <Link to="/">返回首页</Link>
    </main>
  );
}
