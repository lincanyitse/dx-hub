import { ApiStatus } from "~/components/api-status";

export function Dashboard() {
  return (
    <section>
      <h1>仪表盘</h1>
      <p>内容统计和最近询盘会放在这里。</p>
      <ApiStatus />
    </section>
  );
}
