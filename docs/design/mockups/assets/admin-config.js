// admin-config.js — mock-only configuration and the shared nav model.
// In implementation, DEFAULT_LAYOUT becomes import.meta.env.VITE_ADMIN_DEFAULT_LAYOUT.
window.DXH_ADMIN = {
  DEFAULT_LAYOUT: 'sidebar', // 'sidebar' | 'topnav'
  // Mock for GET /api/admin/preferences/layout: 'ok' | 'unset' | 'fail' | 'off'
  MOCK_LAYOUT_API: 'unset',
  MOCK_REMOTE_LAYOUT: 'topnav',
}

// One nav model for both shells. Layout only changes placement.
window.SHELL_NAV = [
  { id: 'dashboard', label: '概览', href: 'dashboard.html', items: [] },
  {
    id: 'content',
    label: '内容管理',
    items: [
      { id: 'works', label: '作品', href: 'works.html' },
      { id: 'blog', label: '博客', href: 'blog.html' },
    ],
  },
  { id: 'inquiries', label: '询盘管理', href: 'inquiries.html', items: [] },
  {
    id: 'resume',
    label: '简历管理',
    items: [{ id: 'resume-list', label: '简历列表', href: 'resume-list.html' }],
  },
]
