import { THEME_KEY } from '@dx-hub/shared'

export const API_MODE: 'mock' | 'http' = import.meta.env.VITE_API_MODE === 'http' ? 'http' : 'mock'

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ''

export const DEFAULT_LAYOUT: 'sidebar' | 'topnav' = import.meta.env.VITE_ADMIN_DEFAULT_LAYOUT === 'topnav' ? 'topnav' : 'sidebar'

export const STORAGE = {
  token: 'dxh.auth.token',
  theme: THEME_KEY,
  layoutPrefix: 'dxh.ui.layout.',
  mockRole: 'dxh.mock.role',
} as const

export function layoutKey(userId: number | null | undefined): string {
  return STORAGE.layoutPrefix + (userId ?? 'guest')
}
