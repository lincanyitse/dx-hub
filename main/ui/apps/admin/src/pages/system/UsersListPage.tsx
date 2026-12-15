import { Link, useSearchParams } from 'react-router'

import type { RoleSummary, UserListQuery } from '@dx-hub/api'

import { useAuth } from '@/auth/useAuth'
import { EnabledPill, Pagination } from '@/components/table'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

export function UsersListPage() {
  const { client, user } = useAuth()
  const [params, setParams] = useSearchParams()

  const query: UserListQuery = {
    page: Number(params.get('page') ?? '1'),
    size: Number(params.get('size') ?? '20'),
    q: params.get('q') ?? undefined,
    status: (params.get('status') as UserListQuery['status']) ?? undefined,
    role_id: params.get('role_id') ? Number(params.get('role_id')) : undefined,
  }

  const { data, error, loading } = useAsync(
    () => (client ? client.listUsers(query) : Promise.reject(new Error('未就绪'))),
    [client, query.page, query.size, query.q, query.status, query.role_id],
  )

  const roles = useAsync<RoleSummary[]>(() => (client ? client.listRoles() : Promise.reject(new Error('未就绪'))), [client])

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k)
      else next.set(k, v)
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  const canManage = user?.permissions.includes('user:manage') ?? false

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">用户</h1>
          <p className="page-sub">后台账号与角色分配。停用请修改状态，不提供删除。</p>
        </div>
        <div className="page-actions">
          {canManage ? (
            <Link className="btn btn--primary" to="/system/users/new">
              + 新建用户
            </Link>
          ) : null}
        </div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <input aria-label="搜索用户" defaultValue={query.q} onChange={(e) => update({ q: e.target.value })} placeholder="搜索姓名或邮箱" type="search" />
          <select aria-label="状态筛选" onChange={(e) => update({ status: e.target.value })} value={query.status ?? ''}>
            <option value="">全部状态</option>
            <option value="enabled">启用</option>
            <option value="disabled">禁用</option>
          </select>
          <select aria-label="角色筛选" onChange={(e) => update({ role_id: e.target.value })} value={query.role_id ?? ''}>
            <option value="">全部角色</option>
            {roles.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>显示名</th>
                <th>邮箱</th>
                <th>角色</th>
                <th>状态</th>
                <th>最近登录</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((u) => (
                <tr key={u.id}>
                  <td className="cell-title">
                    <Link to={`/system/users/${u.id}`}>{u.display_name}</Link>
                  </td>
                  <td>{u.email}</td>
                  <td>{u.roles.map((r) => r.name).join('、') || '—'}</td>
                  <td>
                    <EnabledPill status={u.status} />
                  </td>
                  <td className="num">{fmtDateTime(u.last_login_at)}</td>
                  <td>
                    <div className="row-actions">
                      <Link to={`/system/users/${u.id}`}>编辑</Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data && data.items.length === 0 ? (
            <div className="empty-row">
              <strong>还没有用户</strong>
              点击右上角「新建用户」创建账号。
            </div>
          ) : null}
          {loading ? <div className="empty-row">加载中…</div> : null}
          {error ? <div className="empty-row">{error}</div> : null}
        </div>

        {data ? <Pagination data={data} onPage={(p) => update({ page: String(p) })} onSize={(size) => update({ size: String(size) })} /> : null}
      </section>
    </>
  )
}
