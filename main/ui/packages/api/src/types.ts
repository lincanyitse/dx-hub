import type { components, paths } from './schema'

type S = components['schemas']

export type { components, paths }

export type AdminUser = S['AdminUser']
export type CurrentUser = S['CurrentUser']
export type LayoutPreference = S['LayoutPreference']
export type MenuNode = S['MenuNode']
export type MenuTree = S['MenuTree']
export type NavigationTree = S['NavigationTree']
export type PermissionCode = S['PermissionCode']
export type Permission = S['Permission']
export type RoleRef = S['RoleRef']

export type Tag = S['Tag']
export type Category = S['Category']

/** `{ items: T[] }` 形状（无分页的清单接口）。 */
export type ItemList<T> = { items: T[] }
export type TagList = ItemList<Tag>
export type PermissionList = ItemList<Permission>

export type WorkList = S['WorkList']
export type WorkSummary = S['WorkSummary']
export type WorkDetail = S['WorkDetail']
export type WorkInput = S['WorkInput']
export type WorkCreate = S['WorkCreate']
export type WorkUpdate = S['WorkUpdate']
export type ContentStatus = S['ContentStatus']
export type WorkStatus = NonNullable<paths['/api/admin/works']['get']['parameters']['query']>['status']

export type LoginRequest = S['LoginRequest']
export type LoginResponse = S['LoginResponse']

export type Paginated<T> = {
  items: T[]
  total: number
  page: number
  size: number
}
