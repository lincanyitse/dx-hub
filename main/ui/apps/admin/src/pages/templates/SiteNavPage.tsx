import { useEffect, useState } from 'react'

import type { SiteNavItemOut } from '@dx-hub/api'

import { SiteNavDialog } from './SiteNavDialog'
import { moveItem } from './templateUi'
import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { formatApiError } from '@/lib/errors'
import { useAsync } from '@/lib/useAsync'

export function SiteNavPage() {
  const { client } = useAuth()
  const { data, loading, error: loadError, reload, setData } = useAsync(() => (client ? client.listSiteNav() : Promise.resolve([])), [client])
  const [rows, setRows] = useState<SiteNavItemOut[]>([])
  const [dirtyOrder, setDirtyOrder] = useState(false)
  const [dialog, setDialog] = useState<{ initial: SiteNavItemOut | null } | null>(null)
  const [deleting, setDeleting] = useState<SiteNavItemOut | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (data && !dirtyOrder) setRows(data)
  }, [data, dirtyOrder])

  async function saveOrder() {
    if (!client) return
    setBusy(true)
    setError(null)
    try {
      const updated = await client.orderSiteNav(rows.map((r) => r.id))
      setRows(updated)
      setData(updated)
      setDirtyOrder(false)
      setNotice('导航顺序已保存，公开站约 20 秒自动重建后生效。')
    } catch (err) {
      setError(formatApiError(err, '保存顺序失败'))
    } finally {
      setBusy(false)
    }
  }

  async function toggleEnabled(item: SiteNavItemOut) {
    if (!client) return
    setError(null)
    try {
      const saved = await client.updateSiteNavItem(item.id, { enabled: !item.enabled })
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
      await client.deleteSiteNavItem(deleting.id)
      setDeleting(null)
      reload()
    } catch (err) {
      setError(formatApiError(err, '删除导航失败'))
      setDeleting(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">导航管理</h1>
          <p className="page-sub">管理公开站顶部导航（桌面与手机菜单共用、全站统一、一级平铺）。每条导航可关联一套内容模板（点击打开该模板渲染的页面），也可填自定义链接。</p>
        </div>
        <div className="page-actions">
          <MenuAction code="site-nav-edit">
            <button className="btn btn--primary" onClick={() => setDialog({ initial: null })} type="button">
              + 新增导航
            </button>
          </MenuAction>
        </div>
      </div>

      {error || loadError ? <div className="login-error">{error ?? loadError}</div> : null}
      {notice ? (
        <div className="muted" style={{ marginBottom: 12 }}>
          {notice}
        </div>
      ) : null}

      <section className="card">
        <div className="card__head">
          <span>导航项（共 {rows.length} 项）</span>
          {dirtyOrder ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="muted" style={{ fontSize: 12 }}>
                顺序已调整（未保存）
              </span>
              <button className="btn btn--sm btn--primary" disabled={busy} onClick={() => void saveOrder()} type="button">
                保存顺序
              </button>
            </div>
          ) : null}
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>顺序</th>
                <th>导航名称</th>
                <th>关联目标</th>
                <th>跳转地址</th>
                <th>打开方式</th>
                <th>显示</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item, idx) => (
                <tr key={item.id}>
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
                  <td className="cell-title">{item.label}</td>
                  <td>
                    {item.template_id != null ? (
                      <div>
                        <div>{item.template_name ?? '（模板已删除）'}</div>
                        <div className="muted" style={{ fontSize: 12 }}>
                          内容模板 #{item.template_id}
                        </div>
                      </div>
                    ) : (
                      <span className="pill pill--closed">自定义链接</span>
                    )}
                  </td>
                  <td>
                    <code style={{ fontSize: 12 }}>{item.url}</code>
                  </td>
                  <td className="muted">{item.target_blank ? '新窗口' : '当前窗口'}</td>
                  <td>
                    <input aria-label={`显示导航 ${item.label}`} checked={item.enabled} onChange={() => void toggleEnabled(item)} type="checkbox" />
                  </td>
                  <td>
                    <MenuAction code="site-nav-edit">
                      <div className="row-actions">
                        <button onClick={() => setDialog({ initial: item })} type="button">
                          编辑
                        </button>
                        <button className="danger" onClick={() => setDeleting(item)} type="button">
                          删除
                        </button>
                      </div>
                    </MenuAction>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading ? <div className="empty-row">加载中…</div> : null}
          {!loading && rows.length === 0 ? <div className="empty-row">还没有导航项，点击右上「+ 新增导航」创建。</div> : null}
        </div>
      </section>

      {dialog ? (
        <SiteNavDialog
          initial={dialog.initial}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null)
            setDirtyOrder(false)
            setNotice('导航已保存，公开站自动重建后生效。')
            reload()
          }}
        />
      ) : null}

      <ConfirmDialog
        busy={busy}
        message={deleting ? `仅移除导航项「${deleting.label}」，不会删除对应的模板内容。确认删除该导航入口？` : ''}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void doDelete()}
        open={deleting !== null}
        title="删除导航项"
      />
    </>
  )
}
