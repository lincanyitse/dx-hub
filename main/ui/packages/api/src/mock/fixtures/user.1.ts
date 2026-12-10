// source: docs/design/mockups/data/admin/user.1.json
import type { UserDetail } from '../../types'

export const user1 = {
  id: 1,
  email: 'admin@example.com',
  display_name: '林澈',
  status: 'enabled',
  roles: [
    {
      id: 1,
      code: 'admin',
      name: '超级管理员',
    },
  ],
  last_login_at: '2026-12-10T01:00:00Z',
  created_at: '2025-01-05T00:00:00Z',
  updated_at: '2026-12-10T01:00:00Z',
} satisfies UserDetail
