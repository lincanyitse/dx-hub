import type { ElementType, ReactNode } from "react";

import styles from "./Card.module.css";

export function Card({
  as: Tag = "div",
  interactive = false,
  className = "",
  children,
}: {
  as?: ElementType;
  interactive?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return <Tag className={`${styles.card} ${interactive ? styles.interactive : ""} ${className}`.trim()}>{children}</Tag>;
}

export function CardGrid({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <ul className={`${styles.grid} ${className}`.trim()}>{children}</ul>;
}
