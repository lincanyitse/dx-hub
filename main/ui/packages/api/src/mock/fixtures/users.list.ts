// source: docs/design/mockups/data/admin/users.list.json
import type { UserList } from '../../types'

export const usersList = {
  total: 3,
  page: 1,
  size: 20,
  items: [
    {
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
    },
    {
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
    },
    {
      id: 3,
      email: 'assistant@example.com',
      display_name: '实习助理',
      status: 'disabled',
      roles: [
        {
          id: 2,
          code: 'editor',
          name: '内容编辑',
        },
      ],
      last_login_at: null,
      created_at: '2026-05-06T09:00:00Z',
      updated_at: '2026-11-01T12:00:00Z',
    },
  ],
} satisfies UserList
