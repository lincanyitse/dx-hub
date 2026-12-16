// source: docs/design/mockups/data/admin/auth.login.json
import type { LoginResponse } from '../../types'

export const authLogin = {
  token: 'mock.jwt.token',
  user: {
    id: 1,
    email: 'admin@example.com',
    display_name: '林澈',
    last_login_at: '2026-12-10T01:00:00Z',
    status: 'enabled',
    roles: [
      {
        id: 1,
        code: 'admin',
        name: '超级管理员',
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
      'user:read',
      'user:manage',
      'role:read',
      'role:manage',
      'menu:read',
      'menu:manage',
      'dict:read',
      'dict:manage',
      'log:read',
      'media:write',
      'site:read',
      'site:rebuild',
      'backup:read',
      'backup:restore',
    ],
  },
} satisfies LoginResponse
