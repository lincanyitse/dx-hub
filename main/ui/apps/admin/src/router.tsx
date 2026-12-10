import { createBrowserRouter, Navigate } from 'react-router'

import { RequireAuth, RequirePermission } from '@/auth/guards'
import { AdminShell } from '@/layout/AdminShell'
import { LoginPage } from '@/pages/login/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { UsersPlaceholderPage } from '@/pages/system/UsersPlaceholderPage'
import { WorkEditorPage } from '@/pages/works/WorkEditorPage'
import { WorksListPage } from '@/pages/works/WorksListPage'

const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'

export const router = createBrowserRouter(
  [
    { path: '/login', element: <LoginPage /> },
    {
      element: <RequireAuth />,
      children: [
        {
          element: <AdminShell />,
          children: [
            {
              path: '/',
              element: <Navigate replace to="/works" />,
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
              path: '/system/users',
              element: (
                <RequirePermission codes={['user:read']}>
                  <UsersPlaceholderPage />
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
