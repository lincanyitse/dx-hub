import type { ComponentType } from "react";

import styles from "./Breadcrumbs.module.css";

export type Crumb = { label: string; href?: string };

export function Breadcrumbs({
  items,
  linkAs,
}: {
  items: Crumb[];
  /** 传入 router 的 Link 适配器（如 react-router 的 Link），不传则用 <a>。 */
  linkAs?: ComponentType<{ to: string; className?: string; children: React.ReactNode }>;
}) {
  const LinkLike = linkAs;
  return (
    <nav className={styles.nav} aria-label="面包屑">
      <ol className={styles.list}>
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`}>
              {item.href && !last ? (
                LinkLike ? (
                  <LinkLike to={item.href} className={styles.item}>
                    {item.label}
                  </LinkLike>
                ) : (
                  <a className={styles.item} href={item.href}>
                    {item.label}
                  </a>
                )
              ) : (
                <span className={last ? styles.current : styles.item}>{item.label}</span>
              )}
              {last ? null : <span className={styles.separator}> / </span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
