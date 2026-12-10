// admin-config.js — mock-only configuration and the offline nav fallback.
// In implementation, DEFAULT_LAYOUT becomes import.meta.env.VITE_ADMIN_DEFAULT_LAYOUT.
window.DXH_ADMIN = {
  DEFAULT_LAYOUT: 'sidebar', // 'sidebar' | 'topnav'
  // Mock for GET /api/admin/preferences/layout: 'ok' | 'unset' | 'fail' | 'off'
  MOCK_LAYOUT_API: 'unset',
  MOCK_REMOTE_LAYOUT: 'topnav',
  // 'admin' | 'editor' — also settable with ?as=editor
  MOCK_ROLE: 'admin',
}

// Offline fallback used when the menu fixture cannot be fetched (file://).
// Mirrors data/admin/menus.list.json's directory -> menu shape (buttons omitted).
// Keep in sync with that fixture; HTTP loads always use the fixture.
window.SHELL_NAV = [
  {
    id: 'dashboard',
    label: '概览',
    items: [{ id: 'dashboard-view', label: '概览', href: 'dashboard.html', perm: 'dashboard:read' }],
  },
  {
    id: 'content',
    label: '内容管理',
    items: [
      { id: 'works', label: '作品', href: 'works.html', perm: 'work:read' },
      { id: 'blog', label: '博客', href: 'blog.html', perm: 'post:read' },
    ],
  },
  {
    id: 'inquiries',
    label: '询盘管理',
    items: [{ id: 'inquiry-list', label: '询盘', href: 'inquiries.html', perm: 'inquiry:read' }],
  },
  {
    id: 'resume',
    label: '简历管理',
    items: [{ id: 'resume-list', label: '简历列表', href: 'resume-list.html', perm: 'resume:read' }],
  },
  {
    id: 'system',
    label: '系统管理',
    items: [
      { id: 'users', label: '用户', href: 'users.html', perm: 'user:read' },
      { id: 'roles', label: '角色', href: 'roles.html', perm: 'role:read' },
      { id: 'menus', label: '菜单', href: 'menus.html', perm: 'menu:read' },
      { id: 'dicts', label: '字典', href: 'dict-types.html', perm: 'dict:read' },
      { id: 'logs', label: '操作日志', href: 'logs.html', perm: 'log:read' },
    ],
  },
]
