import { useState } from 'react'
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
  const { data, loading, error: loadError, reload } = useAsync(() => (client ? client.listPageTemplates() : Promise.resolve([])), [client])
  const [pageFilter, setPageFilter] = useState('')
  const [q, setQ] = useState('')
  const [dialog, setDialog] = useState<DialogState>(null)
  const [deleting, setDeleting] = useState<PageTemplateOut | null>(null)
  const [activating, setActivating] = useState<PageTemplateOut | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const rows = (data ?? []).filter((t) => {
    if (pageFilter && t.page_key !== pageFilter) return false
    if (q.trim()) {
      const kw = q.trim().toLowerCase()
      return t.name.toLowerCase().includes(kw) || t.code.toLowerCase().includes(kw)
    }
    return true
  })

  async function doActivate() {
    if (!client || !activating) return
    setBusy(true)
    setError(null)
    try {
      await client.activatePageTemplate(activating.id)
      setActivating(null)
      setNotice(`已将「${activating.name}」设为${pageKeyLabel(activating.page_key)}当前使用模板；公开站约 20 秒防抖自动重建后生效。`)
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
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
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
              {rows.map((t) => (
                <tr key={t.id}>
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
              ))}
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

      {activating ? (
        <div
          aria-label="设为当前使用模板"
          aria-modal="true"
          role="dialog"
          style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'rgb(16 24 40 / 0.45)', zIndex: 900 }}
        >
          <div className="card" style={{ padding: 24, maxWidth: 420, width: 'calc(100% - 32px)' }}>
            <h2 style={{ fontSize: 16, marginTop: 0 }}>切换当前使用模板</h2>
            <p className="muted">
              确定将「{activating.name}」设为{pageKeyLabel(activating.page_key)}的当前使用模板吗？切换后公开站将按该模板自动重建（约 20 秒防抖后触发）。
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setActivating(null)} type="button">
                取消
              </button>
              <button className="btn btn--primary" disabled={busy} onClick={() => void doActivate()} type="button">
                {busy ? '切换中…' : '确认切换'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
