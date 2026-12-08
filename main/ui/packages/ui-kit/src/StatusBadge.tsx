import styles from "./StatusBadge.module.css";

export type ServiceStatus = "ok" | "degraded" | "unknown";
export type DatabaseState = "up" | "down" | "unknown";

const statusLabel: Record<ServiceStatus, string> = {
  ok: "正常",
  degraded: "降级",
  unknown: "未知",
};

export function StatusBadge({
  status,
  database,
  version,
  label,
}: {
  status: ServiceStatus;
  database: DatabaseState;
  version?: string;
  label?: string;
}) {
  return (
    <p className={styles.badge} data-status={status}>
      <span className={styles.label}>{label ?? statusLabel[status]}</span>
      <span>数据库 {database}</span>
      {version ? <span>版本 {version}</span> : null}
    </p>
  );
}
