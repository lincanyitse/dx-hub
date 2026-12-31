import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'

import type { ColumnItemOut, PageColumnOut } from '@dx-hub/api'

import { ColumnItemPickerDialog } from './ColumnItemPickerDialog'
import { isNativeLayout, LAYOUT_TYPE_LABELS, TARGET_TYPE_LABELS, targetAdminLink } from './templateUi'
import { TreeGroup } from './TreeGroup'
import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { Modal } from '@/components/Modal'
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
  const [picker, setPicker] = useState<{ tab: 'pick' | 'import'; seriesSlug?: string | null } | null>(autoImportSeries ? { tab: 'import', seriesSlug: autoImportSeries } : null)
  const [editingItem, setEditingItem] = useState<ColumnItemOut | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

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
      reload()
      onRefreshSidebar()
    } catch (err) {
      setError(formatApiError(err, '移除关联失败'))
    } finally {
      setBusy(false)
    }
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
                <th>序号</th>
                <th>类型</th>
                <th>内容</th>
                <th>公开状态</th>
                <th>显示</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td className="num muted" title="数字越小越靠前">
                    {item.sort_order}
                  </td>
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
                      <MenuAction code="items-edit">
                        <button onClick={() => setEditingItem(item)} type="button">
                          编辑
                        </button>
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
            setPicker(null)
            onRefreshSidebar()
            if (autoImportSeries) onConsumeAutoImport()
            setNotice(message)
            setError(null)
          }}
        />
      ) : null}

      {editingItem ? (
        <ColumnItemEditDialog
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSaved={(saved) => {
            setData((prev) => (prev ?? []).map((r) => (r.id === saved.id ? saved : r)))
            setEditingItem(null)
            setNotice('内容关联已保存，公开站重建后生效。')
            setError(null)
          }}
        />
      ) : null}
    </section>
  )
}

function ColumnItemEditDialog({ item, onClose, onSaved }: { item: ColumnItemOut; onClose: () => void; onSaved: (saved: ColumnItemOut) => void }) {
  const { client } = useAuth()
  const [sortOrder, setSortOrder] = useState(String(item.sort_order))
  const [enabled, setEnabled] = useState(item.enabled)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client) return
    const parsed = Number(sortOrder)
    if (sortOrder.trim() === '' || !Number.isInteger(parsed) || parsed < 0) {
      setFormError('序号须为大于等于 0 的整数')
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      const saved = await client.updateColumnItem(item.id, { sort_order: parsed, enabled })
      onSaved(saved)
    } catch (err) {
      setFormError(formatApiError(err, '保存内容关联失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      bodyGap={14}
      footer={
        <>
          <button className="btn" onClick={onClose} type="button">
            取消
          </button>
          <button className="btn btn--primary" disabled={busy} type="submit">
            {busy ? '保存中…' : '保存'}
          </button>
        </>
      }
      label="编辑内容关联"
      onClose={onClose}
      onSubmit={(e) => void save(e)}
      title="编辑内容关联"
    >
      {formError ? <div className="login-error">{formError}</div> : null}
      <div className="field">
        <label>关联内容</label>
        <div>{item.title}</div>
      </div>
      <div className="field">
        <label htmlFor="item-sort-order">序号（数字越小越靠前）</label>
        <input id="item-sort-order" min={0} onChange={(e) => setSortOrder(e.target.value)} type="number" value={sortOrder} />
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input checked={enabled} onChange={(e) => setEnabled(e.target.checked)} type="checkbox" />
        在公开站显示该关联
      </label>
    </Modal>
  )
}
