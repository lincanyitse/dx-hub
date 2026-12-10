// source: docs/design/mockups/data/admin/user.2.json
import type { UserDetail } from '../../types'

export const user2 = {
  id: 2,
  email: 'editor@example.com',
  display_name: '周编辑',
  status: 'enabled',
  roles: [
    {
      id: 2,
      code: 'editor',
      name: '内容编辑',
    },
  ],
  last_login_at: '2026-12-09T15:20:00Z',
  created_at: '2025-03-02T10:00:00Z',
  updated_at: '2026-12-09T15:20:00Z',
} satisfies UserDetail
