// source: docs/design/mockups/data/admin/role.3.json
import type { RoleDetail } from '../../types'

export const role3 = {
  id: 3,
  code: 'viewer',
  name: '只读访客',
  description: '只读查看',
  is_system: false,
  status: 'disabled',
  user_count: 0,
  permission_count: 4,
  created_at: '2026-02-11T08:30:00Z',
  permission_codes: ['dashboard:read', 'work:read', 'post:read', 'inquiry:read'],
} satisfies RoleDetail
