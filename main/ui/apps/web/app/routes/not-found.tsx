import { Link } from "react-router";

import { buildMeta } from "~/lib/seo";

export function meta() {
  return buildMeta("页面不存在", "请求的页面不存在。", "/404", { noindex: true });
}

export default function NotFound() {
  return (
    <section>
      <h1>页面不存在</h1>
      <p className="lead">这个地址没有对应的页面。</p>
      <Link className="button" to="/">
        返回首页
      </Link>
    </section>
  );
}
