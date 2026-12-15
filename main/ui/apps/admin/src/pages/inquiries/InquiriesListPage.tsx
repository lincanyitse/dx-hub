import { Link, useSearchParams } from 'react-router'

import type { InquiryListQuery, InquiryStatus } from '@dx-hub/api'

import { useAuth } from '@/auth/useAuth'
import { InquiryPill, Pagination } from '@/components/table'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

export function InquiriesListPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()

  const query: InquiryListQuery = {
    page: Number(params.get('page') ?? '1'),
    size: Number(params.get('size') ?? '20'),
    status: (params.get('status') as InquiryStatus) ?? undefined,
    q: params.get('q') ?? undefined,
  }

  const { data, error, loading } = useAsync(
    () => (client ? client.listInquiries(query) : Promise.reject(new Error('未就绪'))),
    [client, query.page, query.size, query.status, query.q],
  )

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k)
      else next.set(k, v)
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  const counts = data?.counts

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">询盘</h1>
          <p className="page-sub">按状态跟进合作线索。</p>
        </div>
      </div>

      <section className="card">
        <div className="tabs" role="tablist" aria-label="询盘状态">
          {(
            [
              ['', '全部', counts?.all],
              ['new', '新', counts?.new],
              ['following', '跟进', counts?.following],
              ['won', '成交', counts?.won],
              ['closed', '关闭', counts?.closed],
            ] as const
          ).map(([key, label, count]) => (
            <button
              aria-selected={query.status === key || (!query.status && key === '')}
              className={query.status === key || (!query.status && key === '') ? 'is-active' : ''}
              key={key || 'all'}
              onClick={() => update({ status: key })}
              role="tab"
              type="button"
            >
              {label}
              {count != null ? <span className="tab-count">{count}</span> : null}
            </button>
          ))}
        </div>

        <div className="filter-bar">
          <input aria-label="搜索询盘" defaultValue={query.q} onChange={(e) => update({ q: e.target.value })} placeholder="搜索姓名或邮箱" type="search" />
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>姓名</th>
                <th>邮箱</th>
                <th>项目类型</th>
                <th>预算</th>
                <th>状态</th>
                <th>提交时间</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((q) => (
                <tr key={q.id}>
                  <td className="cell-title">
                    <Link to={`/inquiries/${q.id}`}>{q.name}</Link>
                  </td>
                  <td>{q.email}</td>
                  <td>{q.project_type}</td>
                  <td>{q.budget}</td>
                  <td>
                    <InquiryPill status={q.status} />
                  </td>
                  <td className="num">{fmtDateTime(q.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data && data.items.length === 0 ? (
            <div className="empty-row">
              <strong>暂无询盘</strong>
              新的询盘提交后会出现在这里。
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
