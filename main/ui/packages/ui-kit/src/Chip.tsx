import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";

import styles from "./Chip.module.css";

export function Chip({ children, ...rest }: { children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a className={styles.chip} {...rest}>
      {children}
    </a>
  );
}

export function ChipButton({
  pressed,
  children,
  ...rest
}: { pressed: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={styles.chip} aria-pressed={pressed} {...rest}>
      {children}
    </button>
  );
}

/** 静态展示用的标签（无交互）。 */
export function ChipList({ items }: { items: { key: string; label: string }[] }) {
  return (
    <ul className="chip-list">
      {items.map((item) => (
        <li key={item.key} className={styles.chip}>
          {item.label}
        </li>
      ))}
    </ul>
  );
}
