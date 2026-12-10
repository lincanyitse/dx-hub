/** 日期显示：ISO 时间取前 10 位，避免时区导致日期跳动；空值返回占位。 */
export function formatDate(iso: string | null | undefined, fallback = "—"): string {
  if (!iso) {
    return fallback;
  }
  return iso.slice(0, 10);
}

/** 后台列表用：带时分秒的本地时间。 */
export function formatDateTime(iso: string | null | undefined, fallback = "—"): string {
  if (!iso) {
    return fallback;
  }
  return new Date(iso).toLocaleString("zh-CN");
}
