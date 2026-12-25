import { createBrowserRouter, Navigate } from 'react-router'

import { RequireAuth, RequirePermission } from '@/auth/guards'
import { AdminShell } from '@/layout/AdminShell'
import { NavigationProvider } from '@/layout/NavigationProvider'
import { DashboardPage } from '@/pages/DashboardPage'
import { InitPage } from '@/pages/InitPage'
import { InquiriesListPage } from '@/pages/inquiries/InquiriesListPage'
import { InquiryDetailPage } from '@/pages/inquiries/InquiryDetailPage'
import { LoginPage } from '@/pages/login/LoginPage'
import { MediaLibraryPage } from '@/pages/media/MediaLibraryPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { PostEditorPage } from '@/pages/posts/PostEditorPage'
import { PostsListPage } from '@/pages/posts/PostsListPage'
import { ResumeEditorPage } from '@/pages/resumes/ResumeEditorPage'
import { ResumesListPage } from '@/pages/resumes/ResumesListPage'
import { BackupPage } from '@/pages/system/BackupPage'
import { DictItemsPage } from '@/pages/system/DictItemsPage'
import { DictTypesPage } from '@/pages/system/DictTypesPage'
import { LogsPage } from '@/pages/system/LogsPage'
import { MenusPage } from '@/pages/system/MenusPage'
import { RoleEditorPage } from '@/pages/system/RoleEditorPage'
import { RolesListPage } from '@/pages/system/RolesListPage'
import { SitePage } from '@/pages/system/SitePage'
import { StoragePage } from '@/pages/system/StoragePage'
import { SystemVarsPage } from '@/pages/system/SystemVarsPage'
import { UserEditorPage } from '@/pages/system/UserEditorPage'
import { UsersListPage } from '@/pages/system/UsersListPage'
import { ColumnContentsPage } from '@/pages/templates/ColumnContentsPage'
import { ColumnsPage } from '@/pages/templates/ColumnsPage'
import { SiteNavPage } from '@/pages/templates/SiteNavPage'
import { TemplatesPage } from '@/pages/templates/TemplatesPage'
import { WorkEditorPage } from '@/pages/works/WorkEditorPage'
import { WorksListPage } from '@/pages/works/WorksListPage'

// 入口路径可在部署时通过 ADMIN_PATH 配置：服务端会改写 <base href>，这里运行时读取。
const basename = (() => {
  const href = document.querySelector('base')?.getAttribute('href')
  if (href) {
    try {
      return new URL(href, window.location.origin).pathname.replace(/\/$/, '') || '/'
    } catch {
      /* fall through */
    }
  }
  return import.meta.env.BASE_URL.replace(/\/$/, '') || '/'
})()

export const router = createBrowserRouter(
  [
    { path: '/login', element: <LoginPage /> },
    { path: '/init', element: <InitPage /> },
    {
      element: <RequireAuth />,
      children: [
        {
          element: (
            <NavigationProvider>
              <AdminShell />
            </NavigationProvider>
          ),
          children: [
            {
              path: '/',
              element: (
                <RequirePermission codes={['dashboard:read']}>
                  <DashboardPage />
                </RequirePermission>
              ),
            },

            {
              path: '/works',
              element: (
                <RequirePermission codes={['work:read']}>
                  <WorksListPage />
                </RequirePermission>
              ),
            },
            {
              path: '/works/new',
              handle: { crumb: '新建作品' },
              element: (
                <RequirePermission codes={['work:read']}>
                  <WorkEditorPage />
                </RequirePermission>
              ),
            },
            {
              path: '/works/:id',
              element: (
                <RequirePermission codes={['work:read']}>
                  <WorkEditorPage />
                </RequirePermission>
              ),
            },

            {
              path: '/posts',
              element: (
                <RequirePermission codes={['post:read']}>
                  <PostsListPage />
                </RequirePermission>
              ),
            },
            {
              path: '/page-templates',
              element: (
                <RequirePermission codes={['page:read']}>
                  <TemplatesPage />
                </RequirePermission>
              ),
            },
            {
              path: '/page-columns',
              element: (
                <RequirePermission codes={['page:read']}>
                  <ColumnsPage />
                </RequirePermission>
              ),
            },
            {
              path: '/column-contents',
              element: (
                <RequirePermission codes={['page:read']}>
                  <ColumnContentsPage />
                </RequirePermission>
              ),
            },
            {
              path: '/site-nav',
              element: (
                <RequirePermission codes={['page:read']}>
                  <SiteNavPage />
                </RequirePermission>
              ),
            },
            {
              path: '/page-modules',
              element: <Navigate to="/page-templates" replace />,
            },
            {
              path: '/posts/new',
              handle: { crumb: '新建文章' },
              element: (
                <RequirePermission codes={['post:read']}>
                  <PostEditorPage />
                </RequirePermission>
              ),
            },
            {
              path: '/posts/:id',
              element: (
                <RequirePermission codes={['post:read']}>
                  <PostEditorPage />
                </RequirePermission>
              ),
            },

            {
              path: '/media',
              element: (
                <RequirePermission codes={['media:read']}>
                  <MediaLibraryPage />
                </RequirePermission>
              ),
            },

            {
              path: '/inquiries',
              element: (
                <RequirePermission codes={['inquiry:read']}>
                  <InquiriesListPage />
                </RequirePermission>
              ),
            },
            {
              path: '/inquiries/:id',
              element: (
                <RequirePermission codes={['inquiry:read']}>
                  <InquiryDetailPage />
                </RequirePermission>
              ),
            },

            {
              path: '/resumes',
              element: (
                <RequirePermission codes={['resume:read']}>
                  <ResumesListPage />
                </RequirePermission>
              ),
            },
            {
              path: '/resumes/new',
              handle: { crumb: '新建简历' },
              element: (
                <RequirePermission codes={['resume:read']}>
                  <ResumeEditorPage />
                </RequirePermission>
              ),
            },
            {
              path: '/resumes/:id',
              element: (
                <RequirePermission codes={['resume:read']}>
                  <ResumeEditorPage />
                </RequirePermission>
              ),
            },

            {
              path: '/system/users',
              element: (
                <RequirePermission codes={['user:read']}>
                  <UsersListPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/users/new',
              handle: { crumb: '新建用户' },
              element: (
                <RequirePermission codes={['user:manage']}>
                  <UserEditorPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/users/:id',
              element: (
                <RequirePermission codes={['user:read']}>
                  <UserEditorPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/roles',
              element: (
                <RequirePermission codes={['role:read']}>
                  <RolesListPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/roles/new',
              handle: { crumb: '新建角色' },
              element: (
                <RequirePermission codes={['role:manage']}>
                  <RoleEditorPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/roles/:id',
              element: (
                <RequirePermission codes={['role:read']}>
                  <RoleEditorPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/menus',
              element: (
                <RequirePermission codes={['menu:read']}>
                  <MenusPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/dicts',
              element: (
                <RequirePermission codes={['dict:read']}>
                  <DictTypesPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/dicts/:id',
              element: (
                <RequirePermission codes={['dict:read']}>
                  <DictItemsPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/logs',
              element: (
                <RequirePermission codes={['log:read']}>
                  <LogsPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/site',
              element: (
                <RequirePermission codes={['site:read']}>
                  <SitePage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/backup',
              element: (
                <RequirePermission codes={['backup:read']}>
                  <BackupPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/vars',
              element: (
                <RequirePermission codes={['sysvar:read']}>
                  <SystemVarsPage />
                </RequirePermission>
              ),
            },
            {
              path: '/system/storage',
              element: (
                <RequirePermission codes={['storage:read']}>
                  <StoragePage />
                </RequirePermission>
              ),
            },

            { path: '*', element: <NotFoundPage /> },
          ],
        },
      ],
    },
  ],
  { basename },
)
