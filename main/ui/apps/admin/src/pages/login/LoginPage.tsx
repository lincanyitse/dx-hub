import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'

import { useAuth } from '@/auth/useAuth'
import { AuthCard, AuthError } from '@/components/AuthCard'
import { API_MODE } from '@/lib/env'
import { formatApiError } from '@/lib/errors'

export function LoginPage() {
  const { login, status } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('admin@example.com')
  const [password, setPassword] = useState('password')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const next = params.get('next') ?? '/'

  if (status === 'authenticated') return <Navigate replace to={next} />
  if (status === 'uninitialized') return <Navigate replace to="/init" />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login({ email, password })
      navigate(next, { replace: true })
    } catch (err) {
      setError(formatApiError(err, '登录失败，请重试'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard subtitle="使用站长账号继续。" title="登录管理后台">
      <AuthError message={error} />

      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="email">邮箱</label>
          <input autoComplete="username" id="email" name="email" onChange={(e) => setEmail(e.target.value)} type="email" value={email} />
        </div>
        <div className="field">
          <label htmlFor="password">密码</label>
          <input autoComplete="current-password" id="password" name="password" onChange={(e) => setPassword(e.target.value)} type="password" value={password} />
        </div>
        <button className="btn btn--primary" disabled={busy} type="submit">
          {busy ? '登录中…' : '登录'}
        </button>
      </form>

      <div className="login-foot">
        {API_MODE === 'mock' ? <span>演示账号：admin@example.com 或 editor@example.com（密码任意 8 位以上）</span> : <span>使用管理员账号登录。</span>}
      </div>
    </AuthCard>
  )
}
