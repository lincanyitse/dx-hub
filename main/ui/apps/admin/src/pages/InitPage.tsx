import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'

import { useAuth } from '@/auth/useAuth'
import { AuthCard, AuthError } from '@/components/AuthCard'
import { formatApiError } from '@/lib/errors'

export function InitPage() {
  const { initialize, status } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [siteName, setSiteName] = useState('')
  const [ownerEmail, setOwnerEmail] = useState('')
  const [enablePublicSite, setEnablePublicSite] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (status === 'authenticated') return <Navigate replace to="/" />
  if (status === 'anonymous') return <Navigate replace to="/login" />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (password !== confirm) {
      setError('两次输入的密码不一致')
      return
    }
    setBusy(true)
    try {
      await initialize({
        email,
        display_name: displayName,
        password,
        site_name: siteName.trim() || null,
        owner_email: ownerEmail.trim() || null,
        enable_public_site: enablePublicSite,
      })
      navigate('/', { replace: true })
    } catch (err) {
      setError(formatApiError(err, '初始化失败，请重试'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard subtitle="这是首次启动。创建第一个管理员后，初始化入口不再显示。" title="创建管理员">
      <AuthError message={error} />

      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="email">邮箱</label>
          <input autoComplete="username" id="email" name="email" onChange={(e) => setEmail(e.target.value)} required type="email" value={email} />
        </div>
        <div className="field">
          <label htmlFor="display-name">显示名</label>
          <input autoComplete="name" id="display-name" name="display_name" onChange={(e) => setDisplayName(e.target.value)} required value={displayName} />
        </div>
        <div className="field">
          <label htmlFor="password">密码</label>
          <input autoComplete="new-password" id="password" minLength={8} name="password" onChange={(e) => setPassword(e.target.value)} required type="password" value={password} />
          <span className="hint">至少 8 位。</span>
        </div>
        <div className="field">
          <label htmlFor="confirm">确认密码</label>
          <input autoComplete="new-password" id="confirm" minLength={8} name="confirm" onChange={(e) => setConfirm(e.target.value)} required type="password" value={confirm} />
        </div>

        <fieldset style={{ border: 'none', padding: 0, margin: '4px 0 16px' }}>
          <legend style={{ fontSize: 13, color: 'var(--text-secondary)', padding: 0, marginBottom: 8 }}>站点配置（可选，稍后可改）</legend>
          <div className="field">
            <label htmlFor="site-name">站点名称</label>
            <input id="site-name" maxLength={80} onChange={(e) => setSiteName(e.target.value)} placeholder="将同时作为后台与公开站名称（默认 dx-hub）" value={siteName} />
          </div>
          <div className="field">
            <label htmlFor="owner-email">联系邮箱</label>
            <input id="owner-email" onChange={(e) => setOwnerEmail(e.target.value)} placeholder="用于联系页与页脚展示" type="email" value={ownerEmail} />
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
            <input checked={enablePublicSite} onChange={(e) => setEnablePublicSite(e.target.checked)} type="checkbox" />
            初始化后启用公开站与定时重建
          </label>
        </fieldset>

        <button className="btn btn--primary" disabled={busy} type="submit">
          {busy ? '创建中…' : '创建并进入后台'}
        </button>
      </form>
    </AuthCard>
  )
}
