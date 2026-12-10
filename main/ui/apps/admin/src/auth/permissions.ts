import type { CurrentUser, PermissionCode } from '@dx-hub/api'

/** Single source of permission logic: manage implies read. */
export function can(user: CurrentUser | null, code: PermissionCode): boolean {
  if (!user) return false
  const perms: readonly string[] = user.permissions
  if (perms.includes(code)) return true
  if (code.endsWith(':read')) {
    return perms.includes(code.replace(/:read$/, ':manage'))
  }
  return false
}

export function canAll(user: CurrentUser | null, codes: PermissionCode[]): boolean {
  return codes.every((c) => can(user, c))
}
