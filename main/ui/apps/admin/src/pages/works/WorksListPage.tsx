import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import type { WorkList } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ContentPill, Pagination, TagNames } from '@/components/table'
import { fmtDateTime } from '@/lib/format'

export function WorksListPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<WorkList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const page = Number(params.get('page') ?? '1')
  const status = (params.get('status') as 'draft' | 'published' | null) ?? undefined
  const q = params.get('q') ?? undefined
  const tag = params.get('tag') ?? undefined

  useEffect(() => {
    if (!client) return
    let cancelled = false
    setLoading(true)
    client
      .listWorks({ page, size: 20, status, q, tag })
      .then((res) => {
        if (!cancelled) setData(res)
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
  }, [client, page, status, q, tag])

  const update = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params)
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === '') next.delete(k)
        else next.set(k, v)
      }
      if (!('page' in patch)) next.delete('page')
      setParams(next, { replace: true })
    },
    [params, setParams],
  )

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">作品</h1>
          <p className="page-sub">公开站只展示已发布的作品。</p>
        </div>
        <div className="page-actions">
          <MenuAction code="works-create">
            <Link className="btn btn--primary" to="/works/new">
              + 新建作品
            </Link>
          </MenuAction>
        </div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <input aria-label="搜索标题" defaultValue={q} onChange={(e) => update({ q: e.target.value })} placeholder="搜索标题" type="search" />
          <select aria-label="状态筛选" onChange={(e) => update({ status: e.target.value })} value={status ?? ''}>
            <option value="">全部状态</option>
            <option value="published">已发布</option>
            <option value="draft">草稿</option>
          </select>
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>标题</th>
                <th>标签</th>
                <th>状态</th>
                <th>排序</th>
                <th>更新时间</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((w) => (
                <tr key={w.id}>
                  <td className="cell-title">
                    <Link to={`/works/${w.id}`}>{w.title}</Link>
                  </td>
                  <td>
                    <TagNames tags={w.tags} />
                  </td>
                  <td>
                    <ContentPill publishedAt={w.published_at} status={w.status} />
                  </td>
                  <td className="num">{w.sort_order}</td>
                  <td className="num">{fmtDateTime(w.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {!loading && data && data.items.length === 0 ? (
            <div className="empty-row">
              <strong>还没有作品</strong>
              点击右上角「新建作品」创建第一条记录。
            </div>
          ) : null}
          {loading ? <div className="empty-row">加载中…</div> : null}
          {error ? <div className="empty-row">{error}</div> : null}
        </div>

        {data ? <Pagination data={data} onPage={(p) => update({ page: String(p) })} /> : null}
      </section>
    </>
  )
}
