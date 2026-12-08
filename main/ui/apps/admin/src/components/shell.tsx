import { NavLink, Outlet } from "react-router";

import { adminSite } from "~/site";

import styles from "~/styles/shell.module.css";

export function Shell() {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <span className={styles.brand}>{adminSite.title}</span>
        <nav>
          <NavLink to="/">仪表盘</NavLink>
        </nav>
      </header>
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
