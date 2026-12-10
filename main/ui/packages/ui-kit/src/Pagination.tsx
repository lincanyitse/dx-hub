import styles from "./Pagination.module.css";

type PaginationProps = {
  page: number;
  pageCount: number;
  /** 预渲染场景用 hrefFor 渲染链接，无 JS 也能翻页。 */
  hrefFor?: (page: number) => string;
  onChange?: (page: number) => void;
  label?: string;
};

export function Pagination({ page, pageCount, hrefFor, onChange, label = "分页" }: PaginationProps) {
  if (pageCount <= 1) {
    return null;
  }
  const pages = Array.from({ length: pageCount }, (_, index) => index + 1);
  const previous = page - 1;
  const next = page + 1;

  function item(target: number, text: string, disabled: boolean, current = false) {
    if (current) {
      return (
        <li key={target}>
          <span className={`${styles.item} ${styles.current}`} aria-current="page">
            {text}
          </span>
        </li>
      );
    }
    if (disabled) {
      return (
        <li key={text}>
          <span className={`${styles.item} ${styles.disabled}`} aria-disabled="true">
            {text}
          </span>
        </li>
      );
    }
    return (
      <li key={text}>
        {hrefFor ? (
          <a className={styles.item} href={hrefFor(target)}>
            {text}
          </a>
        ) : (
          <button type="button" className={styles.item} onClick={() => onChange?.(target)}>
            {text}
          </button>
        )}
      </li>
    );
  }

  return (
    <nav className={styles.pagination} aria-label={label}>
      <ul className={styles.links}>
        {item(previous, "上一页", page <= 1)}
        {pages.map((number) => item(number, String(number), false, number === page))}
        {item(next, "下一页", page >= pageCount)}
      </ul>
      <span className={styles.summary}>
        第 {page} / {pageCount} 页
      </span>
    </nav>
  );
}
