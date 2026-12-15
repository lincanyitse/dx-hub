import { useState } from 'react'
import { Link } from 'react-router'

import type { RoleSummary } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EnabledPill } from '@/components/table'
import { useAsync } from '@/lib/useAsync'

export function RolesListPage() {
  const { client } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<RoleSummary | null>(null)

  const { data, loading, reload } = useAsync(() => (client ? client.listRoles() : Promise.reject(new Error('未就绪'))), [client])

  async function remove() {
    if (!client || !confirm) return
    setBusy(true)
    setError(null)
    try {
      await client.deleteRole(confirm.id)
      setConfirm(null)
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
      setConfirm(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">角色</h1>
          <p className="page-sub">系统角色拥有全部权限，不可修改权限或删除。</p>
        </div>
        <div className="page-actions">
          <MenuAction code="roles-create">
            <Link className="btn btn--primary" to="/system/roles/new">
              + 新建角色
            </Link>
          </MenuAction>
        </div>
      </div>

      {error ? <div className="login-error">{error}</div> : null}

      <section className="card">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Code</th>
                <th>名称</th>
                <th>系统</th>
                <th>状态</th>
                <th>用户数</th>
                <th>权限数</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data?.map((r) => (
                <tr key={r.id}>
                  <td>
                    <code>{r.code}</code>
                  </td>
                  <td className="cell-title">
                    <Link to={`/system/roles/${r.id}`}>{r.name}</Link>
                  </td>
                  <td>{r.is_system ? <span className="pill pill--default">系统</span> : '—'}</td>
                  <td>
                    <EnabledPill status={r.status} />
                  </td>
                  <td className="num">{r.user_count}</td>
                  <td className="num">{r.permission_count}</td>
                  <td>
                    <div className="row-actions">
                      <Link to={`/system/roles/${r.id}`}>编辑权限</Link>
                      <MenuAction code="roles-delete">
                        {r.is_system ? null : (
                          <button className="danger" disabled={busy} onClick={() => setConfirm(r)} type="button">
                            删除
                          </button>
                        )}
                      </MenuAction>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data && data.length === 0 ? (
            <div className="empty-row">
              <strong>还没有角色</strong>
              点击右上角「新建角色」创建。
            </div>
          ) : null}
          {loading ? <div className="empty-row">加载中…</div> : null}
        </div>
      </section>

      <ConfirmDialog
        busy={busy}
        message={`删除后无法恢复。仍被用户使用的角色无法删除。`}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void remove()}
        open={confirm !== null}
        title={`删除角色「${confirm?.name ?? ''}」？`}
      />
    </>
  )
}
