import { ApiError } from '@dx-hub/api'

/** 把 ApiError 转成表单可显示的文案：优先字段级校验消息。 */
export function formatApiError(err: unknown, fallback = '操作失败，请重试'): string {
  if (err instanceof ApiError) {
    return err.issues.length ? err.issues.map((i) => i.msg).join('；') : err.detail
  }
  return err instanceof Error ? err.message : fallback
}
