// source: docs/design/mockups/data/admin/auth.me.editor.json
import type { CurrentUser } from '../../types'

export const authMeEditor = {
  id: 2,
  email: 'editor@example.com',
  display_name: '周编辑',
  last_login_at: '2026-12-09T15:20:00Z',
  status: 'enabled',
  roles: [
    {
      id: 2,
      code: 'editor',
      name: '内容编辑',
    },
  ],
  permissions: [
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
} satisfies CurrentUser
