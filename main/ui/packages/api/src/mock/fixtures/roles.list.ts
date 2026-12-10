// source: docs/design/mockups/data/admin/roles.list.json
import type { RoleSummaryList } from '../../types'

export const rolesList = {
  items: [
    {
      id: 1,
      code: 'admin',
      name: '超级管理员',
      description: '内置角色，拥有全部权限',
      is_system: true,
      status: 'enabled',
      user_count: 1,
      permission_count: 21,
      created_at: '2025-01-05T00:00:00Z',
    },
    {
      id: 2,
      code: 'editor',
      name: '内容编辑',
      description: '可维护内容与询盘，无系统管理权限',
      is_system: false,
      status: 'enabled',
      user_count: 2,
      permission_count: 12,
      created_at: '2025-03-02T10:00:00Z',
    },
    {
      id: 3,
      code: 'viewer',
      name: '只读访客',
      description: '只读查看',
      is_system: false,
      status: 'disabled',
      user_count: 0,
      permission_count: 4,
      created_at: '2026-02-11T08:30:00Z',
    },
  ],
} satisfies RoleSummaryList
