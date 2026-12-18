import { useEffect, type ReactNode } from 'react'

import { ThemeToggle } from '@/layout/ThemeToggle'
import { useSystemVars } from '@/lib/useSystemVars'

/** 登录与初始化共用的居中卡片外壳。 */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const { t } = useSystemVars()
  const brand = t('admin.brand_name')
  const subtitleBrand = t('admin.brand_subtitle')

  useEffect(() => {
    document.title = subtitleBrand ? `${brand} ${subtitleBrand}` : brand
  }, [brand, subtitleBrand])

  return (
    <div className="login-page">
      <div style={{ position: 'fixed', top: 16, right: 16 }}>
        <ThemeToggle />
      </div>

      <main>
        <div className="login-card">
          <div className="login-card__brand">
            <span className="shell-sidebar__mark">{brand.slice(0, 1).toUpperCase()}</span>
            {brand}
          </div>
          <h1>{title}</h1>
          <p className="sub">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  )
}

export function AuthError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div className="login-error" role="alert">
      {message}
    </div>
  )
}
