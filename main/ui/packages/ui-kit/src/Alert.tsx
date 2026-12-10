import type { ReactNode } from "react";

import styles from "./Alert.module.css";

export type AlertTone = "info" | "ok" | "warn" | "danger";

export function Alert({ tone = "info", children }: { tone?: AlertTone; children: ReactNode }) {
  return (
    <div className={`${styles.alert} ${styles[tone]}`} role={tone === "danger" ? "alert" : "status"}>
      {children}
    </div>
  );
}
