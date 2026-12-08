import { Link } from "react-router";

import { ApiStatus } from "~/components/api-status";

const SHORTCUTS = [
  { to: "/inquiries", title: "询盘", text: "查看新的合作询盘，更新跟进状态和备注。" },
  { to: "/posts", title: "博客", text: "写文章、预览、发布或定时发布。" },
  { to: "/works", title: "作品", text: "管理作品集，设置首页精选。" },
  { to: "/resume", title: "简历", text: "资料、技能、经历、教育和 PDF。" },
];

export function Dashboard() {
  return (
    <section>
      <h1>仪表盘</h1>
      <ApiStatus />
      <ul className="shortcuts">
        {SHORTCUTS.map((item) => (
          <li key={item.to} className="card">
            <h2>
              <Link to={item.to}>{item.title}</Link>
            </h2>
            <p className="muted">{item.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
