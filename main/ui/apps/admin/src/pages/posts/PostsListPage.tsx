import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import type { PostBatchUpdateItem, PostListQuery, PostSeriesOut, PostSummary } from '@dx-hub/api'

import { PostImportDialog } from './PostImportDialog'
import { SeriesDialog } from './SeriesDialog'
import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { ContentPill, Pagination } from '@/components/table'
import { formatApiError } from '@/lib/errors'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

const FLAT_PAGE_SIZES = [10, 20, 50]
const SERIES_PAGE_SIZES = [50, 100]

type SeriesDialogState = { mode: 'new' } | { mode: 'edit'; series: PostSeriesOut } | null

function parseFlatSize(raw: string | null): number {
  const n = Number(raw)
  return FLAT_PAGE_SIZES.includes(n) ? n : 20
}

function isScheduledPost(p: PostSummary): boolean {
  return p.status === 'published' && !!p.published_at && new Date(p.published_at).getTime() > Date.now()
}

export function PostsListPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const [importState, setImportState] = useState<{ seriesId?: number | null; startOrder?: number } | null>(null)
  const [seriesDialog, setSeriesDialog] = useState<SeriesDialogState>(null)
  const [deletingSeries, setDeletingSeries] = useState<PostSeriesOut | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [batchBusy, setBatchBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionMsg, setActionMsg] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [orderEdits, setOrderEdits] = useState<Record<number, string>>({})
  const [batchTarget, setBatchTarget] = useState('')

  const seriesSlug = params.get('series') ?? ''
  const inSeries = Boolean(seriesSlug)
  const ungrouped = !inSeries && params.get('ungrouped') === '1'
  const hasFilter = Boolean(params.get('q') || params.get('status'))

  const query: PostListQuery = {
    page: Number(params.get('page') ?? '1') || 1,
    size: inSeries ? (params.get('size') === '100' ? 100 : 50) : ungrouped && !params.get('size') ? 50 : parseFlatSize(params.get('size')),
    status: (params.get('status') as PostListQuery['status']) || undefined,
    q: params.get('q') || undefined,
    series: seriesSlug || undefined,
    ungrouped: ungrouped || undefined,
    order: inSeries || ungrouped ? 'chapter' : 'published_desc',
  }

  const { data, error, loading, reload } = useAsync(
    () => (client ? client.listPosts(query) : Promise.reject(new Error('未就绪'))),
    [client, query.page, query.size, query.status, query.q, query.series, query.ungrouped, query.order],
  )
  const series = useAsync(() => (client ? client.listSeries() : Promise.resolve([])), [client])
  const ungroupedTotal = useAsync(() => (client ? client.listPosts({ ungrouped: true, size: 1 }).then((r) => r.total) : Promise.resolve(0)), [client])

  const selectedSeries = inSeries ? ((series.data ?? []).find((s) => s.slug === seriesSlug) ?? null) : null

  const resetLocalSelections = () => {
    setSelectedIds(new Set())
    setOrderEdits({})
    setBatchTarget('')
    setActionMsg(null)
  }

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k)
      else next.set(k, v)
    }
    if (!('page' in patch)) next.delete('page')
    resetLocalSelections()
    setParams(next, { replace: true })
  }

  const selectGroup = (group: { series?: string; ungrouped?: boolean }) => {
    const next = new URLSearchParams()
    if (group.series) next.set('series', group.series)
    else if (group.ungrouped) next.set('ungrouped', '1')
    resetLocalSelections()
    setActionError(null)
    setParams(next)
  }

  const refreshAfterBatch = () => {
    resetLocalSelections()
    reload()
    series.reload()
    ungroupedTotal.reload()
  }

  async function runBatch(items: PostBatchUpdateItem[], successText: string, after?: () => void) {
    if (!client || !items.length) return false
    setBatchBusy(true)
    setActionError(null)
    setActionMsg(null)
    try {
      for (let i = 0; i < items.length; i += 200) {
        await client.batchUpdatePosts({ items: items.slice(i, i + 200) })
      }
      refreshAfterBatch()
      setActionMsg(successText)
      after?.()
      return true
    } catch (err) {
      setActionError(formatApiError(err, '批量操作失败'))
      return false
    } finally {
      setBatchBusy(false)
    }
  }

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

  async function confirmDeleteSeries() {
    if (!client || !deletingSeries) return
    setBatchBusy(true)
    setActionError(null)
    try {
      await client.deleteSeries(deletingSeries.id)
      setDeletingSeries(null)
      series.reload()
      ungroupedTotal.reload()
      selectGroup({})
    } catch (err) {
      setActionError(formatApiError(err, '删除专栏失败'))
    } finally {
      setBatchBusy(false)
    }
  }

  async function saveOrderEdits() {
    const items: PostBatchUpdateItem[] = []
    for (const [key, raw] of Object.entries(orderEdits)) {
      const trimmed = raw.trim()
      if (!trimmed) {
        items.push({ id: Number(key), series_order: null })
      } else if (!/^\d+$/.test(trimmed) || Number(trimmed) < 1) {
        setActionError('章节序号必须是正整数，或留空表示未编号')
        return
      } else {
        items.push({ id: Number(key), series_order: Number(trimmed) })
      }
    }
    await runBatch(items, '章节序号已保存（公开站将自动重建）')
  }

  async function renumberAllChapters() {
    if (!client || !seriesSlug || hasFilter) return
    setBatchBusy(true)
    setActionError(null)
    try {
      const all: PostSummary[] = []
      let page = 1
      for (;;) {
        const res = await client.listPosts({ series: seriesSlug, order: 'chapter', size: 100, page })
        all.push(...res.items)
        if (all.length >= res.total || res.items.length === 0) break
        page += 1
      }
      const items: PostBatchUpdateItem[] = all.map((p, i) => ({ id: p.id, series_order: i + 1 }))
      setBatchBusy(false)
      await runBatch(items, `已将 ${items.length} 个章节按当前顺序重编号为 1..${items.length}`)
    } catch (err) {
      setActionError(formatApiError(err, '重编号失败'))
      setBatchBusy(false)
    }
  }

  async function openImportForSeries(s: PostSeriesOut) {
    if (!client) return
    let maxOrder = 0
    try {
      const res = await client.listPosts({ series: s.slug, order: 'chapter', size: 100 })
      maxOrder = res.items.reduce((m, p) => Math.max(m, p.series_order ?? 0), 0)
    } catch {
      maxOrder = s.post_count ?? 0
    }
    setImportState({ seriesId: s.id, startOrder: maxOrder + 1 })
  }

  const pageItems = data?.items ?? []
  const allChecked = pageItems.length > 0 && pageItems.every((p) => selectedIds.has(p.id))
  const toggleAll = () => {
    const next = new Set(selectedIds)
    if (allChecked) for (const p of pageItems) next.delete(p.id)
    else for (const p of pageItems) next.add(p.id)
    setSelectedIds(next)
  }
  const toggleOne = (id: number) => {
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedIds(next)
  }

  const orderEditCount = Object.keys(orderEdits).length
  const isDirtyOrder = (id: number, current: number | null | undefined) => {
    if (!(id in orderEdits)) return false
    const raw = orderEdits[id].trim()
    const base = current ?? null
    return raw === '' ? base !== null : Number(raw) !== base
  }
  const hasOrderChanges = pageItems.some((p) => isDirtyOrder(p.id, p.series_order))

  const renderRowActions = (p: PostSummary) => (
    <div className="row-actions">
      {p.status === 'draft' ? (
        <MenuAction code="blog-publish">
          <button disabled={busyId === p.id} onClick={() => void act(p, { status: 'published', published_at: new Date().toISOString() })} type="button">
            发布
          </button>
        </MenuAction>
      ) : null}
      {isScheduledPost(p) ? (
        <MenuAction code="blog-publish">
          <button disabled={busyId === p.id} onClick={() => void act(p, { status: 'published', published_at: new Date().toISOString() })} type="button">
            立即解锁
          </button>
        </MenuAction>
      ) : null}
      {p.status === 'published' && !isScheduledPost(p) ? (
        <MenuAction code="blog-retract">
          <button disabled={busyId === p.id} onClick={() => void act(p, { status: 'draft' })} type="button">
            撤回
          </button>
        </MenuAction>
      ) : null}
    </div>
  )

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">博客</h1>
          <p className="page-sub">专栏是独立的连载实体，文章作为资源通过一对多关联归入专栏；按左侧分组分开管理各部小说与文章。</p>
        </div>
        <div className="page-actions">
          <MenuAction code="blog-save">
            <button className="btn" onClick={() => setSeriesDialog({ mode: 'new' })} type="button">
              + 新建专栏
            </button>
          </MenuAction>
          <MenuAction code="blog-import">
            <button className="btn" onClick={() => setImportState({})} type="button">
              批量导入
            </button>
          </MenuAction>
          <MenuAction code="blog-create">
            <Link className="btn btn--primary" to={inSeries && selectedSeries ? `/posts/new?series_id=${selectedSeries.id}` : '/posts/new'}>
              {inSeries ? '+ 新建本章' : '+ 新建文章'}
            </Link>
          </MenuAction>
        </div>
      </div>

      {actionError ? <div className="login-error">{actionError}</div> : null}
      {actionMsg ? (
        <p className="hint" style={{ color: 'var(--accent)', marginTop: -4 }}>
          {actionMsg}
        </p>
      ) : null}

      <div className="split-layout">
        <aside className="card split-layout__side" aria-label="专栏分组">
          <div className="card__head">
            <span>分组 / 专栏</span>
            <button className="btn btn--sm" onClick={() => setSeriesDialog({ mode: 'new' })} type="button">
              + 专栏
            </button>
          </div>
          <div className="tree" style={{ marginTop: 4 }}>
            <button className={`tree__node${!inSeries && !ungrouped ? ' is-active' : ''}`} onClick={() => selectGroup({})} type="button">
              <span style={{ flex: 1 }}>全部文章</span>
            </button>
            <button className={`tree__node${ungrouped ? ' is-active' : ''}`} onClick={() => selectGroup({ ungrouped: true })} type="button">
              <span style={{ flex: 1 }}>未关联专栏</span>
              {ungroupedTotal.data ? (
                <span className="muted" style={{ fontSize: 12 }}>
                  {ungroupedTotal.data}
                </span>
              ) : null}
            </button>
            <div style={{ borderTop: '1px solid var(--border, #e5e7eb)', margin: '8px 4px' }} />
            {(series.data ?? []).map((s) => (
              <button
                className={`tree__node${seriesSlug === s.slug ? ' is-active' : ''}`}
                key={s.id}
                onClick={() => selectGroup({ series: s.slug })}
                title={`${s.title}（${s.status === 'completed' ? '已完结' : '连载中'}，${s.post_count} 篇）`}
                type="button"
              >
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
                <span className="muted" style={{ fontSize: 11, flexShrink: 0 }}>
                  {s.status === 'completed' ? '完结' : '连载'} · {s.post_count}
                </span>
              </button>
            ))}
            {!series.loading && !(series.data ?? []).length ? <div className="empty-row">还没有专栏，点击上方「+ 专栏」创建小说或系列。</div> : null}
          </div>
        </aside>

        <section className="card split-layout__main">
          {inSeries ? (
            selectedSeries ? (
              <div style={{ borderBottom: '1px solid var(--border, #e5e7eb)', padding: '16px 16px 12px', marginBottom: 12 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 18 }}>
                      {selectedSeries.title}{' '}
                      <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>
                        （{selectedSeries.status === 'completed' ? '已完结' : '连载中'} · {selectedSeries.post_count} 篇 · slug: {selectedSeries.slug}）
                      </span>
                    </h2>
                    {selectedSeries.summary ? (
                      <p className="hint" style={{ margin: '6px 0 0' }}>
                        {selectedSeries.summary}
                      </p>
                    ) : null}
                  </div>
                  <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                    <MenuAction code="blog-save">
                      <button className="btn btn--sm" onClick={() => setSeriesDialog({ mode: 'edit', series: selectedSeries })} type="button">
                        编辑专栏
                      </button>
                    </MenuAction>
                    <MenuAction code="blog-import">
                      <button className="btn btn--sm" onClick={() => void openImportForSeries(selectedSeries)} type="button">
                        导入到此专栏
                      </button>
                    </MenuAction>
                    <MenuAction code="blog-create">
                      <Link className="btn btn--sm btn--primary" to={`/posts/new?series_id=${selectedSeries.id}`}>
                        + 新建本章
                      </Link>
                    </MenuAction>
                    <Link className="btn btn--sm" to={`/page-modules?page=home&add=series_chapters&series_id=${selectedSeries.id}`}>
                      在页面模板中展示
                    </Link>
                    <a className="btn btn--sm" href={`/blog/series/${selectedSeries.slug}/`} rel="noopener noreferrer" target="_blank">
                      公开页 ↗
                    </a>
                    <MenuAction code="blog-retract">
                      <button className="btn btn--sm is-danger" onClick={() => setDeletingSeries(selectedSeries)} type="button">
                        删除专栏
                      </button>
                    </MenuAction>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ padding: '16px 16px 0' }}>{series.loading ? <p className="hint">加载专栏信息…</p> : <p className="hint">未找到该专栏（可能已被删除）。</p>}</div>
            )
          ) : null}

          <div className="filter-bar">
            <input aria-label="搜索标题" onChange={(e) => update({ q: e.target.value })} placeholder="搜索标题" type="search" value={query.q ?? ''} />
            <select aria-label="状态筛选" onChange={(e) => update({ status: e.target.value })} value={query.status ?? ''}>
              <option value="">全部状态</option>
              <option value="published">已发布</option>
              <option value="scheduled">定时发布</option>
              <option value="draft">草稿</option>
            </select>
            <span className="muted" style={{ fontSize: 12 }}>
              {inSeries
                ? '按章节序号正序排列（与公开阅读顺序一致）'
                : ungrouped
                  ? '未关联文章按发布时间正序：从上到下的顺序就是批量关联时的编号顺序'
                  : '全部文章资源（按发布时间倒序）'}
            </span>
          </div>

          {inSeries ? (
            <div className="filter-bar" style={{ paddingTop: 0, borderTop: 0, flexWrap: 'wrap' }}>
              <MenuAction code="blog-save">
                <button className="btn btn--sm btn--primary" disabled={batchBusy || !hasOrderChanges} onClick={() => void saveOrderEdits()} type="button">
                  保存序号{hasOrderChanges ? `（改动 ${orderEditCount} 项）` : ''}
                </button>
              </MenuAction>
              <MenuAction code="blog-save">
                <button
                  className="btn btn--sm"
                  disabled={batchBusy || hasFilter || !data || data.total === 0}
                  onClick={() => void renumberAllChapters()}
                  title={hasFilter ? '请先清除搜索或状态筛选后再重编号全部章节' : '按当前显示顺序将本专栏章节编号整理为 1、2、3…'}
                  type="button"
                >
                  重编号为 1..N
                </button>
              </MenuAction>
              {hasFilter ? <span className="hint">清除筛选后可对本专栏全部章节重编号</span> : null}
            </div>
          ) : null}

          {selectedIds.size > 0 ? (
            <div className="filter-bar" style={{ background: 'var(--surface-muted, #f8fafc)', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13 }}>已选 {selectedIds.size} 篇：</span>
              <select aria-label="目标专栏" onChange={(e) => setBatchTarget(e.target.value)} value={batchTarget}>
                <option value="">选择要关联到的专栏…</option>
                {(series.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              <MenuAction code="blog-save">
                <button
                  className="btn btn--sm btn--primary"
                  disabled={batchBusy || !batchTarget}
                  onClick={() =>
                    void runBatch(
                      pageItems.filter((p) => selectedIds.has(p.id)).map((p) => ({ id: p.id, series_id: Number(batchTarget) })),
                      '已建立专栏关联（未指定序号的文章已自动排到专栏末尾）',
                    )
                  }
                  type="button"
                >
                  关联到专栏
                </button>
              </MenuAction>
              <MenuAction code="blog-retract">
                <button
                  className="btn btn--sm"
                  disabled={batchBusy}
                  onClick={() =>
                    void runBatch(
                      pageItems.filter((p) => selectedIds.has(p.id)).map((p) => ({ id: p.id, series_id: null })),
                      '已解除所选文章的专栏关联',
                    )
                  }
                  type="button"
                >
                  解除关联
                </button>
              </MenuAction>
            </div>
          ) : null}

          <div className="table-wrap">
            {inSeries ? (
              <table className="data">
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>
                      <input aria-label="全选本页" checked={allChecked} onChange={toggleAll} type="checkbox" />
                    </th>
                    <th style={{ width: 88 }}>序号</th>
                    <th>标题</th>
                    <th>状态</th>
                    <th>发布时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((p) => {
                    const changed = isDirtyOrder(p.id, p.series_order)
                    return (
                      <tr key={p.id} style={changed ? { background: 'var(--accent-soft, #fef3c7)' } : undefined}>
                        <td>
                          <input aria-label={`选择 ${p.title}`} checked={selectedIds.has(p.id)} onChange={() => toggleOne(p.id)} type="checkbox" />
                        </td>
                        <td>
                          <input
                            aria-label={`${p.title} 章节序号`}
                            min={1}
                            onChange={(e) => {
                              const v = e.target.value
                              setOrderEdits((prev) => {
                                const next = { ...prev }
                                const base = p.series_order != null ? String(p.series_order) : ''
                                if (v === base) delete next[p.id]
                                else next[p.id] = v
                                return next
                              })
                            }}
                            placeholder="未编号"
                            style={{ width: 64 }}
                            type="number"
                            value={orderEdits[p.id] ?? (p.series_order != null ? String(p.series_order) : '')}
                          />
                        </td>
                        <td className="cell-title">
                          <Link to={`/posts/${p.id}`}>{p.title}</Link>
                        </td>
                        <td>
                          <ContentPill publishedAt={p.published_at} status={p.status} />
                        </td>
                        <td className="num">{fmtDateTime(p.published_at)}</td>
                        <td>{renderRowActions(p)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ) : (
              <table className="data">
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>
                      <input aria-label="全选本页" checked={allChecked} onChange={toggleAll} type="checkbox" />
                    </th>
                    <th>标题</th>
                    <th>分类</th>
                    <th>所属专栏</th>
                    <th>状态</th>
                    <th>发布时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <input aria-label={`选择 ${p.title}`} checked={selectedIds.has(p.id)} onChange={() => toggleOne(p.id)} type="checkbox" />
                      </td>
                      <td className="cell-title">
                        <Link to={`/posts/${p.id}`}>{p.title}</Link>
                      </td>
                      <td>{p.category?.name ?? '—'}</td>
                      <td>
                        {p.series ? (
                          <button className="btn btn--sm" onClick={() => p.series && selectGroup({ series: p.series.slug })} type="button">
                            {p.series.title}
                            {p.series_order ? ` #${p.series_order}` : ''}
                          </button>
                        ) : (
                          <span className="muted">未关联</span>
                        )}
                      </td>
                      <td>
                        <ContentPill publishedAt={p.published_at} status={p.status} />
                      </td>
                      <td className="num">{fmtDateTime(p.published_at)}</td>
                      <td>{renderRowActions(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {!loading && data && data.items.length === 0 ? (
              <div className="empty-row">
                <strong>{ungrouped ? '没有未关联专栏的文章' : inSeries ? '该分组下暂无匹配文章' : '还没有文章'}</strong>
                {!inSeries ? ' 可在上方点击「+ 新建文章」或「批量导入」。' : null}
              </div>
            ) : null}
            {loading ? <div className="empty-row">加载中…</div> : null}
            {error ? <div className="empty-row">{error}</div> : null}
          </div>

          {data ? (
            <Pagination
              data={data}
              onPage={(pg) => update({ page: String(pg) })}
              onSize={(size) => update({ size: String(size) })}
              sizeOptions={inSeries ? SERIES_PAGE_SIZES : FLAT_PAGE_SIZES}
            />
          ) : null}
        </section>
      </div>

      {importState ? (
        <PostImportDialog
          defaultSeriesId={importState.seriesId ?? null}
          defaultStartOrder={importState.startOrder}
          onClose={() => setImportState(null)}
          onImported={() => {
            reload()
            series.reload()
            ungroupedTotal.reload()
          }}
        />
      ) : null}
      {seriesDialog ? (
        <SeriesDialog
          initial={seriesDialog.mode === 'edit' ? seriesDialog.series : null}
          onClose={() => setSeriesDialog(null)}
          onSaved={(saved) => {
            const wasNew = seriesDialog.mode === 'new'
            setSeriesDialog(null)
            series.reload()
            if (wasNew) selectGroup({ series: saved.slug })
            else reload()
          }}
        />
      ) : null}
      <ConfirmDialog
        busy={batchBusy}
        message="只会删除专栏本身并解除文章关联，文章不会被删除，可在「未关联专栏」中找到它们。"
        onCancel={() => setDeletingSeries(null)}
        onConfirm={() => void confirmDeleteSeries()}
        open={Boolean(deletingSeries)}
        title={`删除专栏「${deletingSeries?.title ?? ''}」？`}
      />
    </>
  )
}
