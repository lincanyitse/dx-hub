import { useState } from 'react'

import type { ColumnItemOut, PageColumnOut, PostSummary, TargetType } from '@dx-hub/api'

import { TARGET_TYPE_LABELS } from './templateUi'
import { useAuth } from '@/auth/useAuth'
import { ContentPill, Pagination } from '@/components/table'
import { formatApiError } from '@/lib/errors'
import { useAsync } from '@/lib/useAsync'

interface Props {
  column: PageColumnOut
  existingItems: ColumnItemOut[]
  initialTab?: 'pick' | 'import'
  initialSeriesSlug?: string | null
  onClose: () => void
  onSaved: (items: ColumnItemOut[], message: string) => void
}

const EMPTY_PAGE = { items: [], total: 0, page: 1, size: 20 }

export function ColumnItemPickerDialog({ column, existingItems, initialTab = 'pick', initialSeriesSlug, onClose, onSaved }: Props) {
  const { client } = useAuth()
  const [tab, setTab] = useState<'pick' | 'import'>(initialTab)
  const [targetType, setTargetType] = useState<TargetType>('post')
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [q, setQ] = useState('')
  const [pageNum, setPageNum] = useState(1)
  const [statusFilter, setStatusFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // 批量导入状态
  const [importMode, setImportMode] = useState<'series' | 'latest'>('series')
  const [importSeriesSlug, setImportSeriesSlug] = useState(initialSeriesSlug ?? '')
  const [onlyPublished, setOnlyPublished] = useState(true)
  const [replacePostItems, setReplacePostItems] = useState(false)
  const [latestCount, setLatestCount] = useState('10')

  const postQuery = useAsync(
    () =>
      client && tab === 'pick' && targetType === 'post'
        ? client.listPosts({ q: q.trim() || undefined, page: pageNum, size: 20, status: (statusFilter || undefined) as PostListStatus })
        : Promise.resolve(EMPTY_PAGE),
    [client, tab, targetType, q, pageNum, statusFilter],
  )
  const workQuery = useAsync(
    () => (client && tab === 'pick' && targetType === 'work' ? client.listWorks({ q: q.trim() || undefined, page: pageNum, size: 20 }) : Promise.resolve(EMPTY_PAGE)),
    [client, tab, targetType, q, pageNum],
  )
  const seriesQuery = useAsync(() => (client ? client.listSeries() : Promise.resolve([])), [client])
  const seriesList = seriesQuery.data ?? []

  const alreadyInColumn = new Set(existingItems.filter((i) => i.target_type === targetType).map((i) => i.target_id))

  function changeTargetType(tt: TargetType) {
    if (tt === targetType) return
    setTargetType(tt)
    setSelectedIds(new Set())
    setPageNum(1)
    setQ('')
    setFormError(null)
  }

  function toggleId(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function submitManualPick() {
    if (!client) return
    const ids = Array.from(selectedIds)
    if (!ids.length) return
    setBusy(true)
    setFormError(null)
    try {
      const items = await client.addColumnItems({ column_id: column.id, target_type: targetType, target_ids: ids })
      onSaved(items, `已添加 ${ids.length} 条${TARGET_TYPE_LABELS[targetType]}关联，公开站自动重建后生效。`)
    } catch (err) {
      setFormError(formatApiError(err, '添加关联失败'))
    } finally {
      setBusy(false)
    }
  }

  async function submitImport() {
    if (!client) return
    setBusy(true)
    setFormError(null)
    try {
      if (importMode === 'series') {
        if (!importSeriesSlug) {
          setFormError('请先选择要导入的专栏')
          setBusy(false)
          return
        }
        const collected: PostSummary[] = []
        let p = 1
        for (;;) {
          const res = await client.listPosts({ series: importSeriesSlug, order: 'chapter', size: 100, page: p })
          collected.push(...res.items)
          if (collected.length >= res.total || res.items.length === 0) break
          p += 1
        }
        const nowMs = Date.now()
        const filtered = onlyPublished
          ? collected.filter((post) => post.status === 'published' && (!post.published_at || new Date(post.published_at).getTime() <= nowMs))
          : collected
        const ids = filtered.map((post) => post.id)
        if (!ids.length) {
          setFormError('该专栏没有可导入的文章（请检查是否只导已发布）')
          setBusy(false)
          return
        }
        if (replacePostItems) {
          const existingPostAssocIds = existingItems.filter((i) => i.target_type === 'post').map((i) => i.id)
          if (existingPostAssocIds.length) await client.removeColumnItems(existingPostAssocIds)
        }
        const items = await client.addColumnItems({ column_id: column.id, target_type: 'post', target_ids: ids })
        onSaved(items, `已按章节顺序导入「${seriesList.find((s) => s.slug === importSeriesSlug)?.title ?? importSeriesSlug}」的 ${ids.length} 篇文章关联（已自动跳过重复项）。`)
      } else {
        const n = Math.max(1, Math.min(100, Number(latestCount) || 10))
        const res = await client.listPosts({ status: 'published', size: n, page: 1 })
        const ids = res.items.map((post) => post.id)
        if (!ids.length) {
          setFormError('当前没有可导入的已发布文章')
          setBusy(false)
          return
        }
        const items = await client.addColumnItems({ column_id: column.id, target_type: 'post', target_ids: ids })
        onSaved(items, `已导入最新 ${ids.length} 篇已发布文章的关联（重复项已自动跳过）。`)
      }
    } catch (err) {
      setFormError(formatApiError(err, '批量导入失败'))
    } finally {
      setBusy(false)
    }
  }

  const typeLabel = TARGET_TYPE_LABELS[targetType]

  return (
    <div aria-label={`为栏目 ${column.name} 创建关联`} aria-modal="true" className="media-modal" role="dialog" onClick={onClose}>
      <div className="card media-modal__panel" style={{ maxWidth: 780 }} onClick={(e) => e.stopPropagation()}>
        <div className="media-modal__head">
          <h2>创建关联 · {column.name}</h2>
        </div>

        <div className="media-modal__body" style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--border, #e5e7eb)', paddingBottom: 8 }}>
            <button
              className={`btn btn--sm${tab === 'pick' ? ' btn--primary' : ''}`}
              onClick={() => {
                setTab('pick')
                setFormError(null)
              }}
              type="button"
            >
              手动挑选
            </button>
            <button
              className={`btn btn--sm${tab === 'import' ? ' btn--primary' : ''}`}
              onClick={() => {
                setTab('import')
                setFormError(null)
              }}
              type="button"
            >
              一键批量导入
            </button>
          </div>

          {formError ? <div className="login-error">{formError}</div> : null}

          {tab === 'pick' ? (
            <>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <strong>本次关联内容类型：</strong>
                {(['post', 'work', 'series'] as const).map((tt) => (
                  <label key={tt} style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                    <input checked={targetType === tt} name="pick-target-type" onChange={() => changeTargetType(tt)} type="radio" value={tt} />
                    {TARGET_TYPE_LABELS[tt]}
                  </label>
                ))}
                <span className="muted" style={{ fontSize: 12 }}>
                  （选择{TARGET_TYPE_LABELS[targetType]}时只能关联{TARGET_TYPE_LABELS[targetType]}，切换类型会清空本次勾选）
                </span>
              </div>

              {targetType !== 'series' ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    aria-label={`搜索${typeLabel}`}
                    onChange={(e) => {
                      setQ(e.target.value)
                      setPageNum(1)
                    }}
                    placeholder={`搜索${typeLabel}标题…`}
                    style={{ flex: 1 }}
                    value={q}
                  />
                  {targetType === 'post' ? (
                    <select
                      aria-label="文章状态筛选"
                      onChange={(e) => {
                        setStatusFilter(e.target.value)
                        setPageNum(1)
                      }}
                      value={statusFilter}
                    >
                      <option value="">全部状态</option>
                      <option value="published">已发布</option>
                      <option value="draft">草稿</option>
                      <option value="scheduled">定时发布</option>
                    </select>
                  ) : null}
                </div>
              ) : null}

              <div style={{ border: '1px solid var(--border, #e5e7eb)', borderRadius: 6, maxHeight: 360, overflowY: 'auto' }}>
                <table className="data" style={{ margin: 0 }}>
                  <thead>
                    <tr>
                      <th style={{ width: 40 }}>选</th>
                      <th>{typeLabel}名称</th>
                      {targetType === 'post' ? <th>状态</th> : null}
                      <th>状态提示</th>
                    </tr>
                  </thead>
                  <tbody>
                    {targetType === 'post'
                      ? (postQuery.data?.items ?? []).map((post) => {
                          const inCol = alreadyInColumn.has(post.id)
                          return (
                            <tr key={post.id}>
                              <td>
                                <input
                                  aria-label={`选择文章 ${post.title}`}
                                  checked={selectedIds.has(post.id)}
                                  disabled={inCol}
                                  onChange={() => toggleId(post.id)}
                                  type="checkbox"
                                />
                              </td>
                              <td>{post.title}</td>
                              <td>
                                <ContentPill publishedAt={post.published_at} status={post.status} />
                              </td>
                              <td>{inCol ? <span className="pill pill--published">已关联</span> : null}</td>
                            </tr>
                          )
                        })
                      : targetType === 'work'
                        ? (workQuery.data?.items ?? []).map((work) => {
                            const inCol = alreadyInColumn.has(work.id)
                            return (
                              <tr key={work.id}>
                                <td>
                                  <input
                                    aria-label={`选择作品 ${work.title}`}
                                    checked={selectedIds.has(work.id)}
                                    disabled={inCol}
                                    onChange={() => toggleId(work.id)}
                                    type="checkbox"
                                  />
                                </td>
                                <td>{work.title}</td>
                                <td className="muted" style={{ fontSize: 12 }}>
                                  {work.status === 'published' ? '已发布' : '草稿'}
                                </td>
                                <td>{inCol ? <span className="pill pill--published">已关联</span> : null}</td>
                              </tr>
                            )
                          })
                        : seriesList.map((s) => {
                            const inCol = alreadyInColumn.has(s.id)
                            return (
                              <tr key={s.id}>
                                <td>
                                  <input aria-label={`选择专栏 ${s.title}`} checked={selectedIds.has(s.id)} disabled={inCol} onChange={() => toggleId(s.id)} type="checkbox" />
                                </td>
                                <td>
                                  {s.title}{' '}
                                  <span className="muted" style={{ fontSize: 12 }}>
                                    （{s.post_count ?? 0} 章）
                                  </span>
                                </td>
                                <td className="muted" style={{ fontSize: 12 }}>
                                  {s.status === 'completed' ? '已完结' : '连载中'}
                                </td>
                                <td>{inCol ? <span className="pill pill--published">已关联</span> : null}</td>
                              </tr>
                            )
                          })}
                  </tbody>
                </table>
                {(targetType === 'post' && postQuery.loading) || (targetType === 'work' && workQuery.loading) || (targetType === 'series' && seriesQuery.loading) ? (
                  <div className="empty-row">加载{typeLabel}列表中…</div>
                ) : null}
              </div>

              {targetType === 'post' && postQuery.data ? <Pagination data={postQuery.data} onPage={(p) => setPageNum(p)} sizeOptions={[20]} /> : null}
              {targetType === 'work' && workQuery.data ? <Pagination data={workQuery.data} onPage={(p) => setPageNum(p)} sizeOptions={[20]} /> : null}
            </>
          ) : (
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input checked={importMode === 'series'} onChange={() => setImportMode('series')} type="radio" />
                  从专栏导入章节（生成文章关联）
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input checked={importMode === 'latest'} onChange={() => setImportMode('latest')} type="radio" />
                  导入最新 N 篇已发布文章
                </label>
              </div>

              {importMode === 'series' ? (
                <div style={{ display: 'grid', gap: 10 }}>
                  <div className="field">
                    <label htmlFor="import-series">选择来源专栏</label>
                    <select id="import-series" onChange={(e) => setImportSeriesSlug(e.target.value)} value={importSeriesSlug}>
                      <option value="">请选择专栏…</option>
                      {seriesList.map((s) => (
                        <option key={s.id} value={s.slug}>
                          {s.title}（{s.post_count ?? 0} 章）
                        </option>
                      ))}
                    </select>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input checked={onlyPublished} onChange={(e) => setOnlyPublished(e.target.checked)} type="checkbox" />
                    仅导入已发布章节（不含草稿与未到点的定时文章）
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input checked={replacePostItems} onChange={(e) => setReplacePostItems(e.target.checked)} type="checkbox" />
                    导入前先移除当前栏目已有的文章关联（按专栏顺序重新同步）
                  </label>
                  <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                    按专栏内章节序号正序导入为「文章」关联；已存在本栏目的同一篇文章会自动去重。
                  </p>
                </div>
              ) : (
                <div className="field" style={{ maxWidth: 260 }}>
                  <label htmlFor="latest-count">导入条数 N（1–100）</label>
                  <input id="latest-count" max={100} min={1} onChange={(e) => setLatestCount(e.target.value)} type="number" value={latestCount} />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="media-modal__foot" style={{ display: 'flex', gap: 8, justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 13 }}>
            {tab === 'pick' ? `本次已选 ${selectedIds.size} 个${typeLabel}` : '导入目标类型：文章'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={onClose} type="button">
              取消
            </button>
            {tab === 'pick' ? (
              <button className="btn btn--primary" disabled={busy || selectedIds.size === 0} onClick={() => void submitManualPick()} type="button">
                {busy ? '提交中…' : `添加关联（${selectedIds.size}）`}
              </button>
            ) : (
              <button className="btn btn--primary" disabled={busy} onClick={() => void submitImport()} type="button">
                {busy ? '导入中…' : '开始导入'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

type PostListStatus = 'draft' | 'published' | 'scheduled' | undefined
