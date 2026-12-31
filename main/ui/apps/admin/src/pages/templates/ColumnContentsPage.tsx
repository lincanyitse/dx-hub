import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import type { ColumnItemOut, PageColumnOut } from '@dx-hub/api'

import { ColumnItemPickerDialog } from './ColumnItemPickerDialog'
import { isNativeLayout, LAYOUT_TYPE_LABELS, moveItem, TARGET_TYPE_LABELS, targetAdminLink } from './templateUi'
import { TreeGroup } from './TreeGroup'
import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { formatApiError } from '@/lib/errors'
import { useAsync } from '@/lib/useAsync'

export function ColumnContentsPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()

  const tplQuery = useAsync(() => (client ? client.listPageTemplates() : Promise.resolve([])), [client])
  const colQuery = useAsync(() => (client ? client.listPageColumns() : Promise.resolve([])), [client])

  const templates = tplQuery.data ?? []
  const allColumns = colQuery.data ?? []
  const templateMap = new Map(templates.map((t) => [t.id, t]))

  const [autoImportSeries, setAutoImportSeries] = useState<string | null>(null)
  const [pageNotice, setPageNotice] = useState<string | null>(null)

  const urlColId = Number(params.get('column_id')) || null

  const selectedColumn = (urlColId ? allColumns.find((c) => c.id === urlColId) : undefined) ?? allColumns[0] ?? null

  const importSeriesParam = params.get('import_series')
  const handledImportRef = useRef<string | null>(null)

  useEffect(() => {
    if (!importSeriesParam || colQuery.loading) return
    if (handledImportRef.current === importSeriesParam) return
    handledImportRef.current = importSeriesParam

    const explicit = urlColId ? allColumns.find((c) => c.id === urlColId) : undefined
    const targetCol = explicit && !isNativeLayout(explicit.layout_type) ? explicit : allColumns.find((c) => !isNativeLayout(c.layout_type))
    const next = new URLSearchParams(params)
    next.delete('import_series')
    if (targetCol) {
      next.set('column_id', String(targetCol.id))
      setAutoImportSeries(importSeriesParam)
    } else {
      setPageNotice('当前还没有可挂内容的「条目列表 / 封面卡片网格」栏目，请先到「栏目管理」新建一个子栏目。')
    }
    setParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importSeriesParam, colQuery.loading, allColumns])

  function selectColumn(id: number) {
    const next = new URLSearchParams(params)
    next.set('column_id', String(id))
    next.delete('import_series')
    setParams(next)
  }

  const groupedByTemplate = templates
    .map((t) => ({
      template: t,
      columns: allColumns.filter((c) => c.template_id === t.id),
    }))
    .filter((g) => g.columns.length > 0)

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">内容管理</h1>
          <p className="page-sub">左侧选择子栏目，右侧维护挂在该栏目下的内容关联（顺序、类型与公开状态）。</p>
        </div>
      </div>

      {pageNotice ? (
        <div className="card" style={{ padding: '10px 16px', marginBottom: 16, fontSize: 13, display: 'flex', justifyContent: 'space-between' }}>
          <span>{pageNotice}</span>
          <button onClick={() => setPageNotice(null)} style={{ border: 0, background: 'transparent', cursor: 'pointer' }} type="button">
            知道了
          </button>
        </div>
      ) : null}

      <div className="split-layout">
        <aside aria-label="栏目列表" className="card split-layout__side">
          <div className="card__head">
            <span>子栏目</span>
            <Link className="btn btn--sm" to="/page-columns">
              管理栏目
            </Link>
          </div>
          <div className="tree" style={{ marginTop: 4 }}>
            {groupedByTemplate.map(({ template: t, columns: cols }) => (
              <TreeGroup
                active={selectedColumn?.template_id === t.id}
                badge={
                  t.is_active ? (
                    <span className="pill pill--published" style={{ fontSize: 10 }}>
                      当前使用
                    </span>
                  ) : (
                    <span className="muted" style={{ fontSize: 11 }}>
                      {cols.length}
                    </span>
                  )
                }
                key={t.id}
                label={t.name}
              >
                {cols.map((c) => (
                  <button className={`tree__node${selectedColumn?.id === c.id ? ' is-active' : ''}`} key={c.id} onClick={() => selectColumn(c.id)} title={c.name} type="button">
                    <span className="tree__label" style={{ flex: 1 }}>
                      {c.name}
                      {isNativeLayout(c.layout_type) ? '（自动）' : ''}
                    </span>
                    <span className="muted" style={{ fontSize: 11, flexShrink: 0 }}>
                      {isNativeLayout(c.layout_type) ? '自动' : c.item_count}
                    </span>
                  </button>
                ))}
              </TreeGroup>
            ))}
            {colQuery.loading ? <div className="empty-row">加载中…</div> : null}
            {!colQuery.loading && allColumns.length === 0 ? (
              <div className="empty-row">
                还没有子栏目。<Link to="/page-columns">去栏目管理新建 →</Link>
              </div>
            ) : null}
          </div>
        </aside>

        {selectedColumn ? (
          <ColumnItemsPanel
            autoImportSeries={autoImportSeries}
            column={selectedColumn}
            key={selectedColumn.id}
            onConsumeAutoImport={() => setAutoImportSeries(null)}
            onRefreshSidebar={() => colQuery.reload()}
            templateName={templateMap.get(selectedColumn.template_id)?.name ?? ''}
          />
        ) : (
          <section className="card split-layout__main">
            <div className="empty-row">请选择左侧子栏目。</div>
          </section>
        )}
      </div>
    </>
  )
}

function ColumnItemsPanel({
  column,
  templateName,
  autoImportSeries,
  onConsumeAutoImport,
  onRefreshSidebar,
}: {
  column: PageColumnOut
  templateName: string
  autoImportSeries: string | null
  onConsumeAutoImport: () => void
  onRefreshSidebar: () => void
}) {
  const { client } = useAuth()
  const native = isNativeLayout(column.layout_type)
  const {
    data: items,
    loading,
    error: loadError,
    setData,
    reload,
  } = useAsync(() => (client && !native ? client.listColumnItems(column.id) : Promise.resolve([])), [client, column.id, native])
  const rows: ColumnItemOut[] = items ?? []
  const [selectedRowIds, setSelectedRowIds] = useState<Set<number>>(new Set())
  const [dirtyOrder, setDirtyOrder] = useState(false)
  const [picker, setPicker] = useState<{ tab: 'pick' | 'import'; seriesSlug?: string | null } | null>(autoImportSeries ? { tab: 'import', seriesSlug: autoImportSeries } : null)
  const [removingBatch, setRemovingBatch] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function move(idx: number, delta: number) {
    setData((prev) => (prev ? moveItem(prev, idx, delta) : prev))
    setDirtyOrder(true)
  }

  async function saveOrder() {
    if (!client) return
    setBusy(true)
    setError(null)
    try {
      const ordered = await client.orderColumnItems(rows.map((r) => r.id))
      setData(ordered)
      setDirtyOrder(false)
      setNotice('内容关联顺序已保存。')
    } catch (err) {
      setError(formatApiError(err, '保存顺序失败'))
    } finally {
      setBusy(false)
    }
  }

  async function toggleItemEnabled(item: ColumnItemOut) {
    if (!client) return
    setBusy(true)
    setError(null)
    try {
      const saved = await client.updateColumnItem(item.id, { enabled: !item.enabled })
      setData((prev) => (prev ?? []).map((r) => (r.id === saved.id ? saved : r)))
    } catch (err) {
      setError(formatApiError(err, '更新显示状态失败'))
    } finally {
      setBusy(false)
    }
  }

  async function removeIds(ids: number[]) {
    if (!client || !ids.length) return
    setBusy(true)
    setError(null)
    try {
      await client.removeColumnItems(ids)
      setSelectedRowIds(new Set())
      setDirtyOrder(false)
      reload()
      onRefreshSidebar()
    } catch (err) {
      setError(formatApiError(err, '移除关联失败'))
    } finally {
      setBusy(false)
    }
  }

  function toggleSelectAll(checked: boolean) {
    setSelectedRowIds(checked ? new Set(rows.map((r) => r.id)) : new Set())
  }

  return (
    <section aria-label="内容关联表格" className="card split-layout__main">
      <div className="card__head" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <strong>{column.name}</strong>
          <span className="muted" style={{ marginLeft: 10, fontSize: 12, fontWeight: 400 }}>
            {templateName} · {LAYOUT_TYPE_LABELS[column.layout_type] ?? column.layout_type} · 共 {rows.length} 条关联
          </span>
        </div>
        {!native ? (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {selectedRowIds.size > 0 ? (
              <button className="btn btn--sm" disabled={busy} onClick={() => setRemovingBatch(true)} type="button">
                移除所选（{selectedRowIds.size}）
              </button>
            ) : null}
            {dirtyOrder ? (
              <>
                <span className="muted" style={{ fontSize: 12 }}>
                  顺序未保存
                </span>
                <button className="btn btn--sm btn--primary" disabled={busy} onClick={() => void saveOrder()} type="button">
                  保存顺序
                </button>
              </>
            ) : null}
            <MenuAction code="items-edit">
              <button className="btn btn--sm btn--primary" onClick={() => setPicker({ tab: 'pick' })} type="button">
                + 创建关联
              </button>
            </MenuAction>
          </div>
        ) : null}
      </div>

      {error || loadError ? (
        <div className="login-error" style={{ margin: '12px 16px 0' }}>
          {error ?? loadError}
        </div>
      ) : null}
      {notice ? (
        <div className="muted" style={{ padding: '8px 16px 0', fontSize: 12 }}>
          {notice}
        </div>
      ) : null}

      {native ? (
        <div className="empty-row" style={{ padding: 32 }}>
          该栏目为自动取数版式（{LAYOUT_TYPE_LABELS[column.layout_type]}），内容由系统按系统变量或全部已发布文章自动生成，无需在此添加内容关联。
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  <input
                    aria-label="全选关联记录"
                    checked={rows.length > 0 && rows.every((r) => selectedRowIds.has(r.id))}
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                    type="checkbox"
                  />
                </th>
                <th>序号</th>
                <th>类型</th>
                <th>内容</th>
                <th>公开状态</th>
                <th>显示</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item, idx) => (
                <tr key={item.id}>
                  <td>
                    <input
                      aria-label={`选择关联 ${item.title}`}
                      checked={selectedRowIds.has(item.id)}
                      onChange={(e) => {
                        const next = new Set(selectedRowIds)
                        if (e.target.checked) next.add(item.id)
                        else next.delete(item.id)
                        setSelectedRowIds(next)
                      }}
                      type="checkbox"
                    />
                  </td>
                  <td className="num muted">{idx + 1}</td>
                  <td>
                    <span className="pill pill--closed">{TARGET_TYPE_LABELS[item.target_type as 'post' | 'work' | 'series'] ?? item.target_type}</span>
                  </td>
                  <td className="cell-title">
                    <Link to={targetAdminLink(item.target_type, item.target_id, item.slug)}>{item.title}</Link>
                    {item.summary ? (
                      <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>
                        {item.summary.length > 56 ? `${item.summary.slice(0, 56)}…` : item.summary}
                      </div>
                    ) : item.slug ? (
                      <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>
                        {item.slug}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {item.missing ? (
                      <span className="pill pill--draft" style={{ color: 'var(--danger, #b91c1c)' }}>
                        原内容已删除
                      </span>
                    ) : item.is_public ? (
                      <span className="pill pill--published">公开中</span>
                    ) : (
                      <span className="pill pill--draft" title="草稿、定时未到点或无公开章节时，公开站会自动隐藏这条关联">
                        暂不公开
                      </span>
                    )}
                  </td>
                  <td>
                    <input
                      aria-label={`显示内容关联 ${item.title}`}
                      checked={item.enabled}
                      disabled={busy}
                      onChange={() => void toggleItemEnabled(item)}
                      title={item.enabled ? '点击在公开站隐藏这条关联' : '点击在公开站显示这条关联'}
                      type="checkbox"
                    />
                  </td>
                  <td>
                    <div className="row-actions">
                      <button disabled={idx === 0 || busy} onClick={() => move(idx, -1)} type="button">
                        ↑
                      </button>
                      <button disabled={idx === rows.length - 1 || busy} onClick={() => move(idx, 1)} type="button">
                        ↓
                      </button>
                      <MenuAction code="items-edit">
                        <button className="danger" disabled={busy} onClick={() => void removeIds([item.id])} type="button">
                          移除关联
                        </button>
                      </MenuAction>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading ? <div className="empty-row">加载关联中…</div> : null}
          {!loading && rows.length === 0 ? <div className="empty-row">还没有关联内容，点击右上「+ 创建关联」添加文章、作品或专栏。</div> : null}
        </div>
      )}

      {picker ? (
        <ColumnItemPickerDialog
          column={column}
          existingItems={rows}
          initialSeriesSlug={picker.seriesSlug ?? null}
          initialTab={picker.tab}
          onClose={() => {
            setPicker(null)
            if (autoImportSeries) onConsumeAutoImport()
          }}
          onSaved={(nextItems, message) => {
            setData(nextItems)
            setDirtyOrder(false)
            setSelectedRowIds(new Set())
            setPicker(null)
            onRefreshSidebar()
            if (autoImportSeries) onConsumeAutoImport()
            setNotice(message)
            setError(null)
          }}
        />
      ) : null}

      <ConfirmDialog
        busy={busy}
        confirmLabel="移除关联"
        message="仅移除所选内容与该栏目的关联记录，不会删除文章/作品/专栏本身。确认移除？"
        onCancel={() => setRemovingBatch(false)}
        onConfirm={() => {
          setRemovingBatch(false)
          void removeIds(Array.from(selectedRowIds))
        }}
        open={removingBatch}
        title="批量移除关联"
      />
    </section>
  )
}
