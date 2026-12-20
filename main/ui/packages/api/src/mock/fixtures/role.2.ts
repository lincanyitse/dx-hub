// source: docs/design/mockups/data/admin/role.2.json
import type { RoleDetail } from '../../types'

export const role2 = {
  id: 2,
  code: 'editor',
  name: '内容编辑',
  description: '可维护内容与询盘，无系统管理权限',
  is_system: false,
  status: 'enabled',
  user_count: 2,
  permission_count: 14,
  created_at: '2025-03-02T10:00:00Z',
  permission_codes: [
    'dashboard:read',
    'work:read',
    'work:write',
    'post:read',
    'post:write',
    'post:publish',
    'taxonomy:read',
    'taxonomy:write',
    'resume:read',
    'resume:write',
    'inquiry:read',
    'inquiry:update',
    'media:read',
    'media:write',
  ],
} satisfies RoleDetail
