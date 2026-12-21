import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import type { PostListQuery, PostSummary } from '@dx-hub/api'

import { PostImportDialog } from './PostImportDialog'
import { SeriesDialog } from './SeriesDialog'
import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ContentPill, Pagination } from '@/components/table'
import { formatApiError } from '@/lib/errors'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

const PAGE_SIZES = [10, 20, 50]

function parseSize(raw: string | null): number {
  const n = Number(raw)
  return PAGE_SIZES.includes(n) ? n : 20
}

export function PostsListPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const [importing, setImporting] = useState(false)
  const [managingSeries, setManagingSeries] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const query: PostListQuery = {
    page: Number(params.get('page') ?? '1'),
    size: parseSize(params.get('size')),
    status: (params.get('status') as PostListQuery['status']) ?? undefined,
    q: params.get('q') ?? undefined,
    series: params.get('series') ?? undefined,
  }

  const { data, error, loading, reload } = useAsync(
    () => (client ? client.listPosts(query) : Promise.reject(new Error('未就绪'))),
    [client, query.page, query.size, query.status, query.q, query.series],
  )
  const series = useAsync(() => (client ? client.listSeries() : Promise.resolve([])), [client])

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k)
      else next.set(k, v)
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  const now = Date.now()
  const isScheduled = (p: PostSummary) => p.status === 'published' && !!p.published_at && new Date(p.published_at).getTime() > now
  const isPublic = (p: PostSummary) => p.status === 'published' && !isScheduled(p)

  async function act(p: PostSummary, body: { status?: 'draft' | 'published'; published_at?: string }) {
    if (!client) return
    setBusyId(p.id)
    setActionError(null)
    try {
      await client.updatePost(p.id, body)
      reload()
    } catch (err) {
      setActionError(formatApiError(err, '操作失败'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">博客</h1>
          <p className="page-sub">草稿与已发布文章。公开站只展示已发布内容。</p>
        </div>
        <div className="page-actions">
          <MenuAction code="blog-save">
            <button className="btn" onClick={() => setManagingSeries(true)} type="button">
              专栏管理
            </button>
          </MenuAction>
          <MenuAction code="blog-import">
            <button className="btn" onClick={() => setImporting(true)} type="button">
              批量导入
            </button>
          </MenuAction>
          <MenuAction code="blog-create">
            <Link className="btn btn--primary" to="/posts/new">
              + 新建文章
            </Link>
          </MenuAction>
        </div>
      </div>

      {actionError ? <div className="login-error">{actionError}</div> : null}

      <section className="card">
        <div className="filter-bar">
          <input aria-label="搜索标题" defaultValue={query.q} onChange={(e) => update({ q: e.target.value })} placeholder="搜索标题" type="search" />
          <select aria-label="状态筛选" onChange={(e) => update({ status: e.target.value })} value={query.status ?? ''}>
            <option value="">全部状态</option>
            <option value="published">已发布</option>
            <option value="scheduled">定时发布</option>
            <option value="draft">草稿</option>
          </select>
          {series.data?.length ? (
            <select aria-label="专栏筛选" onChange={(e) => update({ series: e.target.value })} value={query.series ?? ''}>
              <option value="">全部专栏</option>
              {series.data.map((s) => (
                <option key={s.id} value={s.slug}>
                  {s.title}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>标题</th>
                <th>分类</th>
                <th>状态</th>
                <th>发布时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((p) => (
                <tr key={p.id}>
                  <td className="cell-title">
                    <Link to={`/posts/${p.id}`}>{p.title}</Link>
                    {p.series ? (
                      <span className="muted" style={{ marginLeft: 6, fontSize: 12 }}>
                        [{p.series.title}
                        {p.series_order ? ` #${p.series_order}` : ''}]
                      </span>
                    ) : null}
                  </td>
                  <td>{p.category?.name ?? '—'}</td>
                  <td>
                    <ContentPill publishedAt={p.published_at} status={p.status} />
                  </td>
                  <td className="num">{fmtDateTime(p.published_at)}</td>
                  <td>
                    <div className="row-actions">
                      {p.status === 'draft' ? (
                        <MenuAction code="blog-publish">
                          <button disabled={busyId === p.id} onClick={() => void act(p, { status: 'published', published_at: new Date().toISOString() })} type="button">
                            发布
                          </button>
                        </MenuAction>
                      ) : null}
                      {isScheduled(p) ? (
                        <MenuAction code="blog-publish">
                          <button disabled={busyId === p.id} onClick={() => void act(p, { status: 'published', published_at: new Date().toISOString() })} type="button">
                            立即解锁
                          </button>
                        </MenuAction>
                      ) : null}
                      {isPublic(p) ? (
                        <MenuAction code="blog-retract">
                          <button disabled={busyId === p.id} onClick={() => void act(p, { status: 'draft' })} type="button">
                            撤回
                          </button>
                        </MenuAction>
                      ) : null}
                    </div>
                  </td>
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

        {data ? <Pagination data={data} onPage={(p) => update({ page: String(p) })} onSize={(size) => update({ size: String(size) })} sizeOptions={PAGE_SIZES} /> : null}
      </section>

      {importing ? <PostImportDialog onClose={() => setImporting(false)} onImported={reload} /> : null}
      {managingSeries ? (
        <SeriesDialog
          onClose={() => {
            setManagingSeries(false)
            reload()
          }}
          onChanged={() => series.reload()}
        />
      ) : null}
    </>
  )
}
