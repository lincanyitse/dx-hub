import { useState } from 'react'
import { useSearchParams } from 'react-router'

import type { LogAction, LogListQuery, OperationLog } from '@dx-hub/api'

import { useAuth } from '@/auth/useAuth'
import { Pagination } from '@/components/table'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

const ACTIONS: LogAction[] = [
  'auth.login',
  'work.create',
  'work.update',
  'work.delete',
  'post.create',
  'post.update',
  'post.publish',
  'post.delete',
  'post.batch_update',
  'page_modules.update',
  'resume.create',
  'resume.update',
  'resume.delete',
  'resume.set_default',
  'inquiry.update_status',
  'inquiry.add_note',
  'user.create',
  'user.update',
  'user.reset_password',
  'user.change_status',
  'role.create',
  'role.update',
  'role.delete',
  'role.set_permissions',
  'menu.create',
  'menu.update',
  'menu.delete',
  'dict_type.create',
  'dict_type.update',
  'dict_type.delete',
  'dict_item.create',
  'dict_item.update',
  'dict_item.delete',
  'backup.restore',
  'sysvar.create',
  'sysvar.update',
  'sysvar.delete',
  'series.create',
  'series.update',
  'series.delete',
  'storage.update',
  'storage.test',
  'post.batch_update',
  'page_modules.update',
  'column_items.update',
  'site_nav.update',
]

export function LogsPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const [detail, setDetail] = useState<OperationLog | null>(null)

  const query: LogListQuery = {
    page: Number(params.get('page') ?? '1'),
    size: Number(params.get('size') ?? '20'),
    q: params.get('q') ?? undefined,
    action: params.get('action') ?? undefined,
  }

  const { data, error, loading } = useAsync(() => (client ? client.listLogs(query) : Promise.reject(new Error('未就绪'))), [client, query.page, query.size, query.q, query.action])

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k)
      else next.set(k, v)
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">操作日志</h1>
          <p className="page-sub">只记录写操作与登录；读请求不记录。</p>
        </div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <input aria-label="搜索日志" defaultValue={query.q} onChange={(e) => update({ q: e.target.value })} placeholder="搜索用户或摘要" type="search" />
          <select aria-label="动作筛选" onChange={(e) => update({ action: e.target.value })} value={query.action ?? ''}>
            <option value="">全部动作</option>
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>时间</th>
                <th>用户</th>
                <th>动作</th>
                <th>对象</th>
                <th>摘要</th>
                <th>IP</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((l) => (
                <tr key={l.id}>
                  <td className="num">{fmtDateTime(l.created_at)}</td>
                  <td>{l.user_email}</td>
                  <td>
                    <code>{l.action}</code>
                  </td>
                  <td>{l.target_type ? `${l.target_type} #${l.target_id ?? ''}` : '—'}</td>
                  <td className="cell-title">{l.summary}</td>
                  <td className="num">{l.ip ?? '—'}</td>
                  <td>
                    <div className="row-actions">
                      <button onClick={() => setDetail(l)} type="button">
                        详情
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data && data.items.length === 0 ? (
            <div className="empty-row">
              <strong>暂无日志</strong>
              写操作发生后会出现在这里。
            </div>
          ) : null}
          {loading ? <div className="empty-row">加载中…</div> : null}
          {error ? <div className="empty-row">{error}</div> : null}
        </div>

        {data ? <Pagination data={data} onPage={(p) => update({ page: String(p) })} onSize={(size) => update({ size: String(size) })} /> : null}
      </section>

      {detail ? (
        <div
          aria-label="日志详情"
          aria-modal="true"
          role="dialog"
          onClick={() => setDetail(null)}
          style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'rgb(16 24 40 / 0.45)', zIndex: 900 }}
        >
          <div className="card" onClick={(e) => e.stopPropagation()} style={{ padding: 24, maxWidth: 560, width: 'calc(100% - 32px)' }}>
            <h2 style={{ fontSize: 16, marginTop: 0 }}>{detail.action}</h2>
            <p>
              <strong>时间</strong> {fmtDateTime(detail.created_at)}
            </p>
            <p>
              <strong>用户</strong> {detail.user_email}
            </p>
            <p>
              <strong>对象</strong> {detail.target_type ? `${detail.target_type} #${detail.target_id ?? ''}` : '—'}
            </p>
            <p>
              <strong>摘要</strong> {detail.summary}
            </p>
            <p>
              <strong>IP</strong> {detail.ip ?? '—'}
            </p>
            <p className="muted" style={{ wordBreak: 'break-all' }}>
              <strong>User-Agent</strong> {detail.user_agent ?? '—'}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setDetail(null)} type="button">
                关闭
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
