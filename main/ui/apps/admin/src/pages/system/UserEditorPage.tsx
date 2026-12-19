import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { ApiError, type RoleSummary, type UserCreate, type UserUpdate } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { EnabledPill } from '@/components/table'

export function UserEditorPage() {
  const { client, user: me } = useAuth()
  const meIsSystemAdmin = me?.roles.some((r) => r.code === 'admin') ?? false
  const { id } = useParams()
  const navigate = useNavigate()
  const isNew = !id

  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState<'enabled' | 'disabled'>('enabled')
  const [roleIds, setRoleIds] = useState<number[]>([])
  const [roles, setRoles] = useState<RoleSummary[]>([])
  const [loading, setLoading] = useState(!isNew)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [resetPassword, setResetPassword] = useState('')

  useEffect(() => {
    if (!client) return
    void client
      .listRoles()
      .then(setRoles)
      .catch(() => setRoles([]))
  }, [client])

  useEffect(() => {
    if (!client || isNew) return
    let cancelled = false
    setLoading(true)
    client
      .getUser(Number(id))
      .then((u) => {
        if (cancelled) return
        setDisplayName(u.display_name)
        setEmail(u.email)
        setStatus(u.status)
        setRoleIds(u.roles.map((r) => r.id))
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : '加载失败')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [client, id, isNew])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!client) return

    const errs: Record<string, string> = {}
    if (!displayName.trim()) errs.display_name = '显示名不能为空'
    if (isNew && !email.includes('@')) errs.email = '邮箱格式不正确'
    if (isNew && password.length < 8) errs.password = '密码至少 8 位'
    setFieldErrors(errs)
    if (Object.keys(errs).length) return

    setBusy(true)
    setError(null)
    try {
      if (isNew) {
        const body: UserCreate = {
          email: email.trim(),
          display_name: displayName.trim(),
          password,
          role_ids: roleIds,
          status,
        }
        const created = await client.createUser(body)
        navigate(`/system/users/${created.id}`, { replace: true })
        return
      }
      const body: UserUpdate = { display_name: displayName.trim(), status, role_ids: roleIds }
      await client.updateUser(Number(id), body)
      setSaved(true)
    } catch (err) {
      if (err instanceof ApiError && err.issues.length) {
        const mapped: Record<string, string> = {}
        for (const issue of err.issues) mapped[String(issue.loc[issue.loc.length - 1])] = issue.msg
        setFieldErrors(mapped)
      } else {
        setError(err instanceof Error ? err.message : '保存失败')
      }
    } finally {
      setBusy(false)
    }
  }

  async function doResetPassword() {
    if (!client || isNew) return
    setBusy(true)
    setError(null)
    try {
      await client.resetUserPassword(Number(id), resetPassword)
      setResetPassword('')
      setSaved(true)
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : '重置密码失败')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="empty-row">加载中…</div>

  return (
    <form onSubmit={(e) => void submit(e)}>
      <div className="page-head">
        <div>
          <h1 className="page-title">{isNew ? '新建用户' : displayName || '编辑用户'}</h1>
          <p className="page-sub">
            <Link to="/system/users">← 返回用户列表</Link>
            {saved ? (
              <span className="muted" style={{ marginLeft: 12 }}>
                已保存
              </span>
            ) : null}
          </p>
        </div>
        <div className="page-actions">
          <Link className="btn" to="/system/users">
            取消
          </Link>
          <MenuAction code="users-update">
            <button className="btn btn--primary" disabled={busy} type="submit">
              保存
            </button>
          </MenuAction>
        </div>
      </div>

      {error ? <div className="login-error">{error}</div> : null}

      <div className="form-grid">
        <section className="card">
          <div className="card__body">
            <div className="field-row">
              <div className="field">
                <label htmlFor="display-name">显示名</label>
                <input id="display-name" onChange={(e) => setDisplayName(e.target.value)} value={displayName} />
                {fieldErrors.display_name ? <span className="hint field-error">{fieldErrors.display_name}</span> : null}
              </div>
              <div className="field">
                <label htmlFor="email">邮箱</label>
                <input disabled={!isNew} id="email" onChange={(e) => setEmail(e.target.value)} value={email} />
                {isNew ? null : <span className="hint">创建后不可修改</span>}
                {fieldErrors.email ? <span className="hint field-error">{fieldErrors.email}</span> : null}
              </div>
            </div>
            {isNew ? (
              <div className="field">
                <label htmlFor="password">初始密码</label>
                <input id="password" onChange={(e) => setPassword(e.target.value)} type="password" value={password} />
                {fieldErrors.password ? <span className="hint field-error">{fieldErrors.password}</span> : null}
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="status">状态</label>
              <select id="status" onChange={(e) => setStatus(e.target.value as 'enabled' | 'disabled')} value={status}>
                <option value="enabled">启用</option>
                <option value="disabled">禁用</option>
              </select>
              {me?.id === Number(id) ? <span className="hint">不能禁用自己</span> : null}
            </div>
            {isNew ? null : (
              <div className="field">
                <label>当前状态</label>
                <div>
                  <EnabledPill status={status} />
                </div>
              </div>
            )}
          </div>
        </section>

        <aside className="rail">
          <section className="card">
            <div className="card__head">
              <span>角色</span>
            </div>
            <div className="card__body">
              {roles
                .filter((r) => meIsSystemAdmin || !r.is_system)
                .map((r) => (
                  <label className="perm-item" key={r.id} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                    <input
                      checked={roleIds.includes(r.id)}
                      onChange={(e) => setRoleIds(e.target.checked ? [...roleIds, r.id] : roleIds.filter((x) => x !== r.id))}
                      type="checkbox"
                    />
                    <span>
                      {r.name} <span className="hint">{r.code}</span>
                    </span>
                  </label>
                ))}
            </div>
          </section>

          {isNew ? null : (
            <MenuAction code="users-reset">
              <section className="card">
                <div className="card__head">
                  <span>重置密码</span>
                </div>
                <div className="card__body">
                  <div className="field">
                    <label htmlFor="new-password">新密码</label>
                    <input id="new-password" onChange={(e) => setResetPassword(e.target.value)} placeholder="至少 8 位" type="password" value={resetPassword} />
                  </div>
                  <button className="btn" disabled={busy || resetPassword.length < 8} onClick={() => void doResetPassword()} type="button">
                    重置密码
                  </button>
                </div>
              </section>
            </MenuAction>
          )}
        </aside>
      </div>
    </form>
  )
}
