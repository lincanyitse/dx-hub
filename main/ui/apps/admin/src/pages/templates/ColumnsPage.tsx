import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import type { PageColumnOut, PageTemplateOut } from '@dx-hub/api'

import { ColumnDialog } from './ColumnDialog'
import { isNativeLayout, LAYOUT_TYPE_LABELS, moveItem, pageKeyLabel } from './templateUi'
import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { formatApiError } from '@/lib/errors'
import { useAsync } from '@/lib/useAsync'

export function ColumnsPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const urlTplId = Number(params.get('template_id')) || null

  const tplQuery = useAsync(() => (client ? client.listPageTemplates() : Promise.resolve([])), [client])
  const templates: PageTemplateOut[] = tplQuery.data ?? []

  const selectedId = (() => {
    if (urlTplId && templates.some((t) => t.id === urlTplId)) return urlTplId
    return (templates.find((t) => t.page_key === 'home' && t.is_active) ?? templates[0])?.id ?? null
  })()
  const selectedTemplate = templates.find((t) => t.id === selectedId) ?? null

  const colQuery = useAsync(() => (client && selectedId != null ? client.listPageColumns(selectedId) : Promise.resolve([])), [client, selectedId])
  const fetchedCols = colQuery.data
  const [rows, setRows] = useState<PageColumnOut[]>([])
  const [loadedTpl, setLoadedTpl] = useState<number | null>(null)
  const [dirtyOrder, setDirtyOrder] = useState(false)
  const [dialog, setDialog] = useState<{ initial: PageColumnOut | null } | null>(null)
  const [deleting, setDeleting] = useState<PageColumnOut | null>(null)
  const [pendingTplId, setPendingTplId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (fetchedCols && selectedId != null && (loadedTpl !== selectedId || !dirtyOrder)) {
      setRows(fetchedCols)
      setLoadedTpl(selectedId)
      setDirtyOrder(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchedCols, selectedId, loadedTpl])

  function selectTemplate(id: number) {
    if (id === selectedId) return
    if (dirtyOrder) {
      setPendingTplId(id)
      return
    }
    const next = new URLSearchParams(params)
    next.set('template_id', String(id))
    setParams(next)
  }

  async function saveOrder() {
    if (!client) return
    setBusy(true)
    setError(null)
    try {
      const updated = await client.orderPageColumns(rows.map((r) => r.id))
      setRows(updated)
      setDirtyOrder(false)
      setNotice('子栏目顺序已保存，公开站重建后生效。')
      colQuery.reload()
    } catch (err) {
      setError(formatApiError(err, '保存顺序失败'))
    } finally {
      setBusy(false)
    }
  }

  async function toggleEnabled(col: PageColumnOut) {
    if (!client) return
    setError(null)
    try {
      const saved = await client.updatePageColumn(col.id, { enabled: !col.enabled })
      setRows((prev) => prev.map((r) => (r.id === saved.id ? saved : r)))
    } catch (err) {
      setError(formatApiError(err, '更新显示状态失败'))
    }
  }

  async function doDelete() {
    if (!client || !deleting) return
    setBusy(true)
    setError(null)
    try {
      await client.deletePageColumn(deleting.id)
      setDeleting(null)
      colQuery.reload()
    } catch (err) {
      setError(formatApiError(err, '删除子栏目失败'))
      setDeleting(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">栏目管理</h1>
          <p className="page-sub">左侧选择一套模板，右侧管理该模板下的子栏目（版式、展示顺序与开关）。</p>
        </div>
      </div>

      {error || tplQuery.error || colQuery.error ? <div className="login-error">{error ?? tplQuery.error ?? colQuery.error}</div> : null}
      {notice ? (
        <div className="muted" style={{ marginBottom: 12 }}>
          {notice}
        </div>
      ) : null}

      <div className="split-layout">
        <aside aria-label="模板列表" className="card split-layout__side">
          <div className="card__head">
            <span>模板</span>
            <Link className="btn btn--sm" to="/page-templates">
              管理模板
            </Link>
          </div>
          <div className="tree" style={{ marginTop: 4 }}>
            {(['home', 'blog'] as const).map((pk) => {
              const group = templates.filter((t) => t.page_key === pk)
              if (!group.length) return null
              return (
                <div key={pk}>
                  <div className="muted" style={{ padding: '8px 10px 4px', fontSize: 12 }}>
                    {pk === 'home' ? '首页模板' : '博客页模板'}
                  </div>
                  {group.map((t) => (
                    <button className={`tree__node${t.id === selectedId ? ' is-active' : ''}`} key={t.id} onClick={() => selectTemplate(t.id)} type="button">
                      <span className="tree__label" style={{ flex: 1 }} title={t.name}>
                        {t.name}
                      </span>
                      {t.is_active ? (
                        <span className="pill pill--published" style={{ fontSize: 11, flexShrink: 0 }}>
                          当前使用
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
              )
            })}
            {tplQuery.loading ? <div className="empty-row">加载中…</div> : null}
          </div>
        </aside>

        <section aria-label="子栏目表格" className="card split-layout__main">
          <div className="card__head" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <strong>{selectedTemplate ? selectedTemplate.name : '未选择模板'}</strong>
              {selectedTemplate ? (
                <span className="muted" style={{ marginLeft: 10, fontSize: 12, fontWeight: 400 }}>
                  <code>{selectedTemplate.code}</code> · {pageKeyLabel(selectedTemplate.page_key)}
                  {selectedTemplate.is_active ? ' · 当前使用' : ''}
                </span>
              ) : null}
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {dirtyOrder ? (
                <>
                  <span className="muted" style={{ fontSize: 12 }}>
                    顺序已调整（未保存）
                  </span>
                  <button className="btn btn--sm btn--primary" disabled={busy} onClick={() => void saveOrder()} type="button">
                    保存顺序
                  </button>
                </>
              ) : null}
              {selectedTemplate ? (
                <MenuAction code="columns-edit">
                  <button className="btn btn--sm btn--primary" disabled={colQuery.loading} onClick={() => setDialog({ initial: null })} type="button">
                    + 新建子栏目
                  </button>
                </MenuAction>
              ) : null}
            </div>
          </div>

          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>顺序</th>
                  <th>栏目名称</th>
                  <th>展示版式</th>
                  <th>内容关联</th>
                  <th>显示</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c, idx) => (
                  <tr key={c.id}>
                    <td>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <span className="muted" style={{ minWidth: 18 }}>
                          {idx + 1}
                        </span>
                        <button
                          className="btn btn--sm"
                          disabled={idx === 0 || busy}
                          onClick={() => {
                            setRows((prev) => moveItem(prev, idx, -1))
                            setDirtyOrder(true)
                          }}
                          title="上移"
                          type="button"
                        >
                          ↑
                        </button>
                        <button
                          className="btn btn--sm"
                          disabled={idx === rows.length - 1 || busy}
                          onClick={() => {
                            setRows((prev) => moveItem(prev, idx, 1))
                            setDirtyOrder(true)
                          }}
                          title="下移"
                          type="button"
                        >
                          ↓
                        </button>
                      </div>
                    </td>
                    <td className="cell-title">
                      <div>{c.name}</div>
                      {c.description ? (
                        <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>
                          {c.description}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span className="pill pill--closed">{LAYOUT_TYPE_LABELS[c.layout_type] ?? c.layout_type}</span>
                    </td>
                    <td>
                      {isNativeLayout(c.layout_type) ? (
                        <span className="muted">自动取数</span>
                      ) : (
                        <div className="row-actions">
                          <span className="muted">{c.item_count} 条</span>
                          <Link to={`/column-contents?column_id=${c.id}`}>管理关联 →</Link>
                        </div>
                      )}
                    </td>
                    <td>
                      <input aria-label={`显示栏目 ${c.name}`} checked={c.enabled} onChange={() => void toggleEnabled(c)} type="checkbox" />
                    </td>
                    <td>
                      <MenuAction code="columns-edit">
                        <div className="row-actions">
                          <button onClick={() => setDialog({ initial: c })} type="button">
                            编辑
                          </button>
                          <button className="danger" onClick={() => setDeleting(c)} type="button">
                            删除
                          </button>
                        </div>
                      </MenuAction>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {colQuery.loading ? <div className="empty-row">加载中…</div> : null}
            {!colQuery.loading && rows.length === 0 ? <div className="empty-row">该模板还没有子栏目，点击右上「+ 新建子栏目」创建。</div> : null}
          </div>
        </section>
      </div>

      {dialog && selectedTemplate ? (
        <ColumnDialog
          existingColumns={colQuery.data ?? rows}
          initial={dialog.initial}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null)
            setDirtyOrder(false)
            setNotice('子栏目已保存。')
            colQuery.reload()
            tplQuery.reload()
          }}
          template={selectedTemplate}
        />
      ) : null}

      <ConfirmDialog
        busy={busy}
        message={deleting ? `删除子栏目「${deleting.name}」会同时删除其全部内容关联记录（不会删除文章/作品/专栏本身），确认删除？` : ''}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void doDelete()}
        open={deleting !== null}
        title="删除子栏目"
      />

      <ConfirmDialog
        confirmLabel="放弃修改并切换"
        message="当前有未保存的子栏目顺序调整，切换模板会丢弃这些调整。确认切换？"
        onCancel={() => setPendingTplId(null)}
        onConfirm={() => {
          if (pendingTplId != null) {
            setDirtyOrder(false)
            const next = new URLSearchParams(params)
            next.set('template_id', String(pendingTplId))
            setParams(next)
          }
          setPendingTplId(null)
        }}
        open={pendingTplId !== null}
        title="存在未保存的排序"
      />
    </>
  )
}
