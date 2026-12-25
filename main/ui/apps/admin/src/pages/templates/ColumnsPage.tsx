import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import type { PageColumnOut, PageTemplateOut } from '@dx-hub/api'

import { ColumnDialog } from './ColumnDialog'
import { isNativeLayout, LAYOUT_TYPE_LABELS, moveItem, pageKeyLabel } from './templateUi'
import { TreeGroup } from './TreeGroup'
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

  const [dirtyOrder, setDirtyOrder] = useState(false)
  const [pendingTplId, setPendingTplId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function switchTo(id: number) {
    setDirtyOrder(false)
    const next = new URLSearchParams(params)
    next.set('template_id', String(id))
    setParams(next)
  }

  function selectTemplate(id: number) {
    if (id === selectedId) return
    if (dirtyOrder) {
      setPendingTplId(id)
      return
    }
    switchTo(id)
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">栏目管理</h1>
          <p className="page-sub">左侧选择一套模板，右侧管理该模板下的子栏目（版式、展示顺序与开关）。</p>
        </div>
      </div>

      {error || tplQuery.error ? <div className="login-error">{error ?? tplQuery.error}</div> : null}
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
                <TreeGroup
                  active={selectedTemplate?.page_key === pk}
                  badge={
                    <span className="muted" style={{ fontSize: 11 }}>
                      {group.length}
                    </span>
                  }
                  key={pk}
                  label={pk === 'home' ? '首页模板' : '博客页模板'}
                >
                  {group.map((t) => (
                    <button className={`tree__node${t.id === selectedId ? ' is-active' : ''}`} key={t.id} onClick={() => selectTemplate(t.id)} title={t.name} type="button">
                      <span className="tree__label" style={{ flex: 1 }}>
                        {t.name}
                      </span>
                      {t.is_active ? (
                        <span className="pill pill--published" style={{ fontSize: 11, flexShrink: 0 }}>
                          当前使用
                        </span>
                      ) : null}
                    </button>
                  ))}
                </TreeGroup>
              )
            })}
            {tplQuery.loading ? <div className="empty-row">加载中…</div> : null}
          </div>
        </aside>

        {selectedTemplate ? (
          <ColumnsTable key={selectedTemplate.id} dirtyOrder={dirtyOrder} onNotice={setNotice} onError={setError} setDirtyOrder={setDirtyOrder} template={selectedTemplate} />
        ) : (
          <section aria-label="子栏目表格" className="card split-layout__main">
            <div className="empty-row">未选择模板</div>
          </section>
        )}
      </div>

      <ConfirmDialog
        confirmLabel="放弃修改并切换"
        message="当前有未保存的子栏目顺序调整，切换模板会丢弃这些调整。确认切换？"
        onCancel={() => setPendingTplId(null)}
        onConfirm={() => {
          if (pendingTplId != null) switchTo(pendingTplId)
          setPendingTplId(null)
        }}
        open={pendingTplId !== null}
        title="存在未保存的排序"
      />
    </>
  )
}

function ColumnsTable({
  template,
  dirtyOrder,
  setDirtyOrder,
  onError,
  onNotice,
}: {
  template: PageTemplateOut
  dirtyOrder: boolean
  setDirtyOrder: (dirty: boolean) => void
  onError: (msg: string | null) => void
  onNotice: (msg: string | null) => void
}) {
  const { client } = useAuth()
  const colQuery = useAsync(() => (client ? client.listPageColumns(template.id) : Promise.resolve([])), [client, template.id])
  const rows = colQuery.data ?? []
  const [dialog, setDialog] = useState<{ initial: PageColumnOut | null } | null>(null)
  const [deleting, setDeleting] = useState<PageColumnOut | null>(null)
  const [busy, setBusy] = useState(false)

  async function saveOrder() {
    if (!client) return
    setBusy(true)
    onError(null)
    try {
      const updated = await client.orderPageColumns(rows.map((r) => r.id))
      colQuery.setData(updated)
      setDirtyOrder(false)
      onNotice('子栏目顺序已保存，公开站重建后生效。')
    } catch (err) {
      onError(formatApiError(err, '保存顺序失败'))
    } finally {
      setBusy(false)
    }
  }

  async function toggleEnabled(col: PageColumnOut) {
    if (!client) return
    onError(null)
    try {
      const saved = await client.updatePageColumn(col.id, { enabled: !col.enabled })
      colQuery.setData((prev) => (prev ?? []).map((r) => (r.id === saved.id ? saved : r)))
    } catch (err) {
      onError(formatApiError(err, '更新显示状态失败'))
    }
  }

  async function doDelete() {
    if (!client || !deleting) return
    setBusy(true)
    onError(null)
    try {
      await client.deletePageColumn(deleting.id)
      setDeleting(null)
      setDirtyOrder(false)
      colQuery.reload()
    } catch (err) {
      onError(formatApiError(err, '删除子栏目失败'))
      setDeleting(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="子栏目表格" className="card split-layout__main">
      <div className="card__head" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <strong>{template.name}</strong>
          <span className="muted" style={{ marginLeft: 10, fontSize: 12, fontWeight: 400 }}>
            <code>{template.code}</code> · {pageKeyLabel(template.page_key)}
            {template.is_active ? ' · 当前使用' : ''}
          </span>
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
          <MenuAction code="columns-edit">
            <button className="btn btn--sm btn--primary" disabled={colQuery.loading} onClick={() => setDialog({ initial: null })} type="button">
              + 新建子栏目
            </button>
          </MenuAction>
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
                        colQuery.setData((prev) => moveItem(prev ?? [], idx, -1))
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
                        colQuery.setData((prev) => moveItem(prev ?? [], idx, 1))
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
        {colQuery.error ? <div className="empty-row">{colQuery.error}</div> : null}
        {!colQuery.loading && !colQuery.error && rows.length === 0 ? <div className="empty-row">该模板还没有子栏目，点击右上「+ 新建子栏目」创建。</div> : null}
      </div>

      {dialog ? (
        <ColumnDialog
          existingColumns={rows}
          initial={dialog.initial}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null)
            setDirtyOrder(false)
            onNotice('子栏目已保存。')
            colQuery.reload()
          }}
          template={template}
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
    </section>
  )
}
