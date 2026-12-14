import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import type { PostListQuery } from '@dx-hub/api'

import { Can } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ContentPill, Pagination } from '@/components/table'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'
import { PostImportDialog } from './PostImportDialog'

export function PostsListPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const [importing, setImporting] = useState(false)

  const query: PostListQuery = {
    page: Number(params.get('page') ?? '1'),
    size: 20,
    status: (params.get('status') as PostListQuery['status']) ?? undefined,
    q: params.get('q') ?? undefined,
  }

  const { data, error, loading, reload } = useAsync(() => (client ? client.listPosts(query) : Promise.reject(new Error('未就绪'))), [client, query.page, query.status, query.q])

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
          <h1 className="page-title">博客</h1>
          <p className="page-sub">草稿与已发布文章。公开站只展示已发布内容。</p>
        </div>
        <div className="page-actions">
          <Can code="post:write">
            <button className="btn" onClick={() => setImporting(true)} type="button">
              批量导入
            </button>
            <Link className="btn btn--primary" to="/posts/new">
              + 新建文章
            </Link>
          </Can>
        </div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <input aria-label="搜索标题" defaultValue={query.q} onChange={(e) => update({ q: e.target.value })} placeholder="搜索标题" type="search" />
          <select aria-label="状态筛选" onChange={(e) => update({ status: e.target.value })} value={query.status ?? ''}>
            <option value="">全部状态</option>
            <option value="published">已发布</option>
            <option value="scheduled">定时发布</option>
            <option value="draft">草稿</option>
          </select>
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>标题</th>
                <th>分类</th>
                <th>状态</th>
                <th>阅读时长</th>
                <th>发布时间</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((p) => (
                <tr key={p.id}>
                  <td className="cell-title">
                    <Link to={`/posts/${p.id}`}>{p.title}</Link>
                  </td>
                  <td>{p.category?.name ?? '—'}</td>
                  <td>
                    <ContentPill publishedAt={p.published_at} status={p.status} />
                  </td>
                  <td className="num">{p.reading_minutes == null ? '—' : `${p.reading_minutes} 分钟`}</td>
                  <td className="num">{fmtDateTime(p.published_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data && data.items.length === 0 ? (
            <div className="empty-row">
              <strong>还没有文章</strong>
              点击右上角「新建文章」开始写作。
            </div>
          ) : null}
          {loading ? <div className="empty-row">加载中…</div> : null}
          {error ? <div className="empty-row">{error}</div> : null}
        </div>

        {data ? <Pagination data={data} onPage={(p) => update({ page: String(p) })} /> : null}
      </section>

      {importing ? <PostImportDialog onClose={() => setImporting(false)} onImported={reload} /> : null}
    </>
  )
}
