import type { ReactNode } from "react";

import styles from "./Field.module.css";

/** 字段错误对应的 aria 属性，配合 Field 使用。 */
export function fieldAria(id: string, error?: string) {
  if (!error) {
    return {};
  }
  return { "aria-invalid": true, "aria-describedby": `${id}-error` } as const;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required = false,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={htmlFor}>
        {label}
        {required ? <span className={styles.required}> *</span> : null}
      </label>
      {children}
      {hint && !error ? <span className={styles.hint}>{hint}</span> : null}
      {error ? (
        <span id={`${htmlFor}-error`} className={styles.error} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
