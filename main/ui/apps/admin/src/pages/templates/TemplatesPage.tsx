import { useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'

import type { PageTemplateOut } from '@dx-hub/api'

import { TemplateDialog } from './TemplateDialog'
import { pageKeyLabel } from './templateUi'
import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { formatApiError } from '@/lib/errors'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

type DialogState = { mode: 'new' } | { mode: 'edit'; tpl: PageTemplateOut } | { mode: 'copy'; tpl: PageTemplateOut } | null

export function TemplatesPage() {
  const { client } = useAuth()
  const { data, loading, error: loadError, reload, setData } = useAsync(() => (client ? client.listPageTemplates() : Promise.resolve([])), [client])
  const [pageFilter, setPageFilter] = useState('')
  const [q, setQ] = useState('')
  const [dialog, setDialog] = useState<DialogState>(null)
  const [deleting, setDeleting] = useState<PageTemplateOut | null>(null)
  const [activating, setActivating] = useState<PageTemplateOut | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [dirtyOrder, setDirtyOrder] = useState(false)
  const [orderDraft, setOrderDraft] = useState<Record<number, string>>({})

  const all = data ?? []
  const rows = all.filter((t) => {
    if (pageFilter && t.page_key !== pageFilter) return false
    if (q.trim()) {
      const kw = q.trim().toLowerCase()
      return t.name.toLowerCase().includes(kw) || t.code.toLowerCase().includes(kw)
    }
    return true
  })

  /** 同一主入口位置分组内的模板列表（保持接口返回的组内顺序）。 */
  function groupOf(pageKey: string, list: PageTemplateOut[] = all) {
    return list.filter((t) => t.page_key === pageKey)
  }

  function groupPosition(t: PageTemplateOut, list: PageTemplateOut[] = all) {
    return groupOf(t.page_key, list).findIndex((x) => x.id === t.id) + 1
  }

  function groupSize(t: PageTemplateOut, list: PageTemplateOut[] = all) {
    return groupOf(t.page_key, list).length
  }

  /** 在某主入口位置分组内，把模板从当前位置移动到目标序号（1 起）。 */
  function moveTemplateTo(id: number, targetPos: number) {
    setData((prev) => {
      const list = (prev ?? []).slice()
      const tpl = list.find((x) => x.id === id)
      if (!tpl) return list
      const ids = groupOf(tpl.page_key, list).map((x) => x.id)
      const curPos = ids.indexOf(id)
      if (curPos < 0) return list
      const nextPos = Math.min(Math.max(targetPos, 0), ids.length - 1)
      if (nextPos === curPos) return list
      ids.splice(curPos, 1)
      ids.splice(nextPos, 0, id)
      const ordered = new Map(list.map((x) => [x.id, x]))
      const group = ids.map((gid) => ordered.get(gid)!)
      const rest = list.filter((x) => x.page_key !== tpl.page_key && x.id !== id)
      const next = tpl.page_key === 'home' ? [...group, ...rest] : [...rest, ...group]
      return next
    })
    setOrderDraft((d) => {
      const next = { ...d }
      delete next[id]
      return next
    })
    setDirtyOrder(true)
  }

  function commitOrderInput(t: PageTemplateOut) {
    const raw = orderDraft[t.id]
    if (raw === undefined) return
    const parsed = Number(raw)
    if (!Number.isInteger(parsed) || parsed < 1) {
      setOrderDraft((d) => {
        const next = { ...d }
        delete next[t.id]
        return next
      })
      return
    }
    moveTemplateTo(t.id, parsed - 1)
  }

  function handleOrderKeyDown(e: KeyboardEvent<HTMLInputElement>, t: PageTemplateOut) {
    if (e.key === 'Enter') {
      e.preventDefault()
      commitOrderInput(t)
    } else if (e.key === 'Escape') {
      setOrderDraft((d) => {
        const next = { ...d }
        delete next[t.id]
        return next
      })
    }
  }

  async function saveTemplateOrder() {
    if (!client) return
    setBusy(true)
    setError(null)
    try {
      const updated = await client.orderPageTemplates(all.map((t) => t.id))
      setData(updated)
      setDirtyOrder(false)
      setOrderDraft({})
      setNotice('模板顺序已保存。')
    } catch (err) {
      setError(formatApiError(err, '保存顺序失败'))
    } finally {
      setBusy(false)
    }
  }

  async function doActivate() {
    if (!client || !activating) return
    setBusy(true)
    setError(null)
    try {
      await client.activatePageTemplate(activating.id)
      setActivating(null)
      setNotice(`已将「${activating.name}」设为${pageKeyLabel(activating.page_key)}当前使用模板；公开站约 20 秒防抖自动重建后生效。`)
      setDirtyOrder(false)
      reload()
    } catch (err) {
      setError(formatApiError(err, '切换失败'))
      setActivating(null)
    } finally {
      setBusy(false)
    }
  }

  async function doDelete() {
    if (!client || !deleting) return
    setBusy(true)
    setError(null)
    try {
      await client.deletePageTemplate(deleting.id)
      setDeleting(null)
      setDirtyOrder(false)
      reload()
    } catch (err) {
      setError(formatApiError(err, '删除失败'))
      setDeleting(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">模板管理</h1>
          <p className="page-sub">每套模板由栏目与内容关联组成。当前使用的模板渲染在主入口（首页 / 或博客 /blog/），每套模板也可通过 /pages/&lt;code&gt;/ 独立访问。</p>
        </div>
        <div className="page-actions">
          <MenuAction code="templates-edit">
            <button className="btn btn--primary" onClick={() => setDialog({ mode: 'new' })} type="button">
              + 新建模板
            </button>
          </MenuAction>
        </div>
      </div>

      {error || loadError ? <div className="login-error">{error ?? loadError}</div> : null}
      {notice ? (
        <div className="card" style={{ padding: '10px 16px', marginBottom: 16, fontSize: 13, display: 'flex', justifyContent: 'space-between' }}>
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} style={{ border: 0, background: 'transparent', cursor: 'pointer' }} type="button">
            知道了
          </button>
        </div>
      ) : null}

      <section className="card">
        <div style={{ display: 'flex', gap: 12, padding: '12px 16px', flexWrap: 'wrap', borderBottom: '1px solid var(--border, #e5e7eb)' }}>
          <select aria-label="按主入口位置筛选" onChange={(e) => setPageFilter(e.target.value)} value={pageFilter}>
            <option value="">全部位置</option>
            <option value="home">首页（/）</option>
            <option value="blog">博客页（/blog/）</option>
          </select>
          <input aria-label="搜索模板" onChange={(e) => setQ(e.target.value)} placeholder="搜索模板名称或 code…" style={{ flex: 1, minWidth: 200 }} value={q} />
          {dirtyOrder ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="muted" style={{ fontSize: 12 }}>
                顺序已调整（未保存）
              </span>
              <button className="btn btn--sm btn--primary" disabled={busy} onClick={() => void saveTemplateOrder()} type="button">
                保存顺序
              </button>
            </div>
          ) : null}
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th style={{ width: 78 }}>序号</th>
                <th>模板名称</th>
                <th>主入口位置</th>
                <th>状态</th>
                <th>独立地址</th>
                <th>子栏目数</th>
                <th>更新时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => {
                const pos = groupPosition(t)
                const size = groupSize(t)
                const draft = orderDraft[t.id]
                return (
                  <tr key={t.id}>
                    <td>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <input
                          aria-label={`模板序号 ${t.name}`}
                          disabled={busy}
                          max={size}
                          min={1}
                          onChange={(e) => setOrderDraft((d) => ({ ...d, [t.id]: e.target.value }))}
                          onBlur={() => commitOrderInput(t)}
                          onFocus={() => setOrderDraft((d) => ({ ...d, [t.id]: d[t.id] ?? String(pos) }))}
                          onKeyDown={(e) => handleOrderKeyDown(e, t)}
                          style={{ width: 44 }}
                          type="number"
                          value={draft ?? String(pos)}
                        />
                        <MenuAction code="templates-edit">
                          <button className="btn btn--sm" disabled={pos <= 1 || busy} onClick={() => moveTemplateTo(t.id, pos - 2)} title="上移" type="button">
                            ↑
                          </button>
                          <button className="btn btn--sm" disabled={pos >= size || busy} onClick={() => moveTemplateTo(t.id, pos)} title="下移" type="button">
                            ↓
                          </button>
                        </MenuAction>
                      </div>
                    </td>
                    <td className="cell-title">
                      <div>{t.name}</div>
                      <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>
                        <code>{t.code}</code>
                      </div>
                      {t.description ? (
                        <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>
                          {t.description}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span className="pill pill--closed">{pageKeyLabel(t.page_key)}</span>
                    </td>
                    <td>{t.is_active ? <span className="pill pill--published">当前使用</span> : <span className="muted">未启用</span>}</td>
                    <td>
                      <code style={{ fontSize: 12 }}>/pages/{t.code}/</code>
                    </td>
                    <td className="num">{t.column_count}</td>
                    <td className="muted" style={{ fontSize: 12 }}>
                      {fmtDateTime(t.updated_at)}
                    </td>
                    <td>
                      <div className="row-actions">
                        <Link to={`/page-columns?template_id=${t.id}`}>栏目管理</Link>
                        <MenuAction code="templates-edit">
                          {!t.is_active ? (
                            <button onClick={() => setActivating(t)} type="button">
                              设为当前使用
                            </button>
                          ) : null}
                          <button onClick={() => setDialog({ mode: 'edit', tpl: t })} type="button">
                            编辑
                          </button>
                          <button onClick={() => setDialog({ mode: 'copy', tpl: t })} type="button">
                            复制
                          </button>
                          <button
                            className="danger"
                            disabled={t.is_active}
                            onClick={() => setDeleting(t)}
                            title={t.is_active ? '当前使用中的模板不可删除，请先切换其他模板' : undefined}
                            type="button"
                          >
                            删除
                          </button>
                        </MenuAction>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {loading ? <div className="empty-row">加载中…</div> : null}
          {!loading && rows.length === 0 ? <div className="empty-row">没有匹配的模板。</div> : null}
        </div>
      </section>

      {dialog ? (
        <TemplateDialog
          copySource={dialog.mode === 'copy' ? dialog.tpl : null}
          initial={dialog.mode === 'edit' ? dialog.tpl : null}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            setDialog(null)
            setDirtyOrder(false)
            setNotice(`已保存模板「${saved.name}」。${saved.is_active ? '' : '当前未启用，可配置栏目与关联后点击「设为当前使用」。'}`)
            reload()
          }}
          templates={data ?? []}
        />
      ) : null}

      <ConfirmDialog
        busy={busy}
        confirmLabel="删除模板"
        message={deleting ? `将删除模板「${deleting.name}」，其下所有子栏目、内容关联记录以及关联到该模板的导航项也会一并移除（不会删除文章/作品本身）。` : ''}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void doDelete()}
        open={deleting !== null}
        title="删除模板"
      />

      <ConfirmDialog
        busy={busy}
        confirmLabel="确认切换"
        danger={false}
        message={activating ? `确定将「${activating.name}」设为${pageKeyLabel(activating.page_key)}的当前使用模板吗？切换后公开站将按该模板自动重建（约 20 秒防抖后触发）。` : ''}
        onCancel={() => setActivating(null)}
        onConfirm={() => void doActivate()}
        open={activating !== null}
        title="切换当前使用模板"
      />
    </>
  )
}
