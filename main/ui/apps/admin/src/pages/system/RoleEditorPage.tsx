import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import type { Permission, PermissionCode } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'

export function RoleEditorPage() {
  const { client } = useAuth()
  const { id } = useParams()
  const navigate = useNavigate()
  const isNew = !id

  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<'enabled' | 'disabled'>('enabled')
  const [isSystem, setIsSystem] = useState(false)
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [selected, setSelected] = useState<PermissionCode[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!client) return
    void client
      .listPermissions()
      .then(setPermissions)
      .catch(() => setPermissions([]))
  }, [client])

  useEffect(() => {
    if (!client) return
    let cancelled = false
    setLoading(true)
    const load = isNew
      ? Promise.resolve(null)
      : client.getRole(Number(id)).then((r) => {
          if (cancelled) return null
          setCode(r.code)
          setName(r.name)
          setDescription(r.description ?? '')
          setStatus(r.status)
          setIsSystem(r.is_system)
          setSelected(r.permission_codes)
          return r
        })
    load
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

  const groups = useMemo(() => {
    const map = new Map<string, { name: string; items: Permission[] }>()
    for (const p of permissions) {
      const entry = map.get(p.group_code) ?? { name: p.group_name, items: [] }
      entry.items.push(p)
      map.set(p.group_code, entry)
    }
    return [...map.entries()]
  }, [permissions])

  function togglePermission(code: PermissionCode) {
    setSelected((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]))
    setSaved(false)
  }

  function toggleGroup(items: Permission[], on: boolean) {
    const codes = items.map((i) => i.code)
    setSelected((prev) => (on ? [...new Set([...prev, ...codes])] : prev.filter((c) => !codes.includes(c))))
    setSaved(false)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!client) return
    if (!name.trim() || (!isNew && !code.trim()) || (isNew && !/^[a-z][a-z0-9_-]{1,30}$/.test(code.trim()))) {
      setError('请填写合法的 code（小写字母开头）与名称')
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (isNew) {
        const created = await client.createRole({ code: code.trim(), name: name.trim(), description, status })
        if (selected.length) await client.setRolePermissions(created.id, selected)
        navigate(`/system/roles/${created.id}`, { replace: true })
        return
      }
      await client.updateRole(Number(id), { name: name.trim(), description, status })
      if (!isSystem) await client.setRolePermissions(Number(id), selected)
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="empty-row">加载中…</div>

  return (
    <form onSubmit={(e) => void submit(e)}>
      <div className="page-head">
        <div>
          <h1 className="page-title">{isNew ? '新建角色' : name || '编辑角色'}</h1>
          <p className="page-sub">
            <Link to="/system/roles">← 返回角色列表</Link>
            {saved ? (
              <span className="muted" style={{ marginLeft: 12 }}>
                已保存
              </span>
            ) : null}
          </p>
        </div>
        <div className="page-actions">
          <Link className="btn" to="/system/roles">
            取消
          </Link>
          <MenuAction code={isNew ? 'roles-create' : 'roles-update'}>
            <button className="btn btn--primary" disabled={busy} type="submit">
              保存
            </button>
          </MenuAction>
        </div>
      </div>

      {isSystem ? <div className="locked-banner">系统角色：拥有全部 21 个权限，不可修改。</div> : null}
      {error ? <div className="login-error">{error}</div> : null}

      <section className="card">
        <div className="card__body">
          <div className="field-row">
            <div className="field">
              <label htmlFor="code">Code</label>
              <input disabled={!isNew} id="code" onChange={(e) => setCode(e.target.value)} value={code} />
              {isNew ? null : <span className="hint">code 创建后不可修改</span>}
            </div>
            <div className="field">
              <label htmlFor="name">名称</label>
              <input id="name" onChange={(e) => setName(e.target.value)} value={name} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="desc">描述</label>
            <input id="desc" onChange={(e) => setDescription(e.target.value)} value={description} />
          </div>
          <div className="field">
            <label htmlFor="status">状态</label>
            <select id="status" onChange={(e) => setStatus(e.target.value as 'enabled' | 'disabled')} value={status}>
              <option value="enabled">启用</option>
              <option value="disabled">禁用</option>
            </select>
          </div>
        </div>
      </section>

      <div className="perm-matrix">
        {groups.map(([groupCode, group]) => {
          const allOn = group.items.every((i) => selected.includes(i.code))
          return (
            <section className="card perm-group" key={groupCode}>
              <div className="card__head">
                <span>{group.name}</span>
                {isSystem ? null : (
                  <label className="perm-item" style={{ display: 'flex', gap: 6 }}>
                    <input checked={allOn} onChange={(e) => toggleGroup(group.items, e.target.checked)} type="checkbox" />
                    <span>全选</span>
                  </label>
                )}
              </div>
              <div className="card__body perm-grid">
                {group.items.map((p) => (
                  <label className="perm-item" key={p.code}>
                    <input checked={isSystem || selected.includes(p.code)} disabled={isSystem} onChange={() => togglePermission(p.code)} type="checkbox" />
                    <span>
                      {p.name}
                      <code>{p.code}</code>
                    </span>
                  </label>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </form>
  )
}
