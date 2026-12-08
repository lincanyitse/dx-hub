import { Link } from "react-router";

export function NotFound() {
  return (
    <section>
      <h1>页面不存在</h1>
      <p className="muted">这个后台地址没有对应的页面。</p>
      <Link to="/">返回仪表盘</Link>
    </section>
  );
}
