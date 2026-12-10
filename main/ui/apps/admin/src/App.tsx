import { RouterProvider } from 'react-router'

import { AuthProvider } from '@/auth/AuthProvider'
import { LayoutProvider } from '@/layout/LayoutProvider'
import { router } from '@/router'

export default function App() {
  return (
    <AuthProvider>
      <LayoutProvider>
        <RouterProvider router={router} />
      </LayoutProvider>
    </AuthProvider>
  )
}
