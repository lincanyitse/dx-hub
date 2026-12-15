import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'

import type { MenuNode, PermissionCode } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { useNavigation } from '@/layout/NavigationProvider'
import { formatApiError } from '@/lib/errors'
import { useAsync } from '@/lib/useAsync'

const TYPE_LABEL = { directory: '目录', menu: '菜单', button: '按钮' }
const TYPE_CLASS = { directory: 'pill--draft', menu: 'pill--published', button: '' }

interface EditDraft {
  id: number
  code: string
  menu_type: MenuNode['menu_type']
  label: string
  path: string
  permission_code: string
  sort_order: string
  hidden: boolean
}

// Tree shows directories and menus; buttons are listed in the right-hand table of their parent.
function flatten(nodes: MenuNode[], depth = 0, out: (MenuNode & { depth: number })[] = []) {
  for (const n of nodes) {
    if (n.menu_type === 'button') continue
    out.push({ ...n, depth })
    flatten(n.children ?? [], depth + 1, out)
  }
  return out
}

function findNode(nodes: MenuNode[], code: string): MenuNode | null {
  for (const n of nodes) {
    if (n.code === code) return n
    const hit = findNode(n.children ?? [], code)
    if (hit) return hit
  }
  return null
}

function toDraft(n: MenuNode): EditDraft {
  return {
    id: n.id,
    code: n.code,
    menu_type: n.menu_type,
    label: n.label,
    path: n.path ?? '',
    permission_code: n.permission_code ?? '',
    sort_order: String(n.sort_order ?? 0),
    hidden: n.hidden,
  }
}

export function MenusPage() {
  const { client } = useAuth()
  const navigation = useNavigation()
  const [params, setParams] = useSearchParams()
  const selected = params.get('node')
  const [draft, setDraft] = useState<EditDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  const { data, loading, error, reload } = useAsync(() => (client ? client.listMenus() : Promise.reject(new Error('未就绪'))), [client])
  const permissions = useAsync(() => (client ? client.listPermissions() : Promise.resolve([])), [client])

  // Table shows one level: top-level by default, or the selected node's children.
  const rows = (() => {
    if (!data) return []
    if (!selected) return data.items.map((n) => ({ ...n, depth: 0 }))
    const found = findNode(data.items, selected)
    return (found?.children ?? []).map((n) => ({ ...n, depth: 0 }))
  })()

  const nodeLabel = selected ? (findNode(data?.items ?? [], selected)?.label ?? null) : null

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client || !draft) return
    setBusy(true)
    setEditError(null)
    try {
      await client.updateMenu(draft.id, {
        label: draft.label.trim(),
        path: draft.menu_type === 'menu' ? draft.path.trim() || null : null,
        permission_code: draft.permission_code ? (draft.permission_code as PermissionCode) : null,
        sort_order: Number(draft.sort_order) || 0,
        hidden: draft.hidden,
      })
      setDraft(null)
      reload()
      navigation.reload()
    } catch (err) {
      setEditError(formatApiError(err, '保存失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">菜单</h1>
          <p className="page-sub">导航由菜单树驱动；隐藏的菜单不出现在导航中。按钮节点的权限码决定页面内操作按钮是否显示。</p>
        </div>
      </div>

      <div className="split-layout">
        <aside className="card split-layout__side">
          <div className="card__head">
            <span>菜单树</span>
          </div>
          <div className="tree">
            <button
              className={'tree__node tree__node--all' + (selected ? '' : ' is-active')}
              onClick={() => {
                const next = new URLSearchParams(params)
                next.delete('node')
                setParams(next, { replace: true })
              }}
              type="button"
            >
              <span className="tree__label">全部菜单</span>
            </button>
            {data
              ? flatten(data.items).map((n) => (
                  <button
                    className={'tree__node tree__node--' + n.menu_type + (selected === n.code ? ' is-active' : '')}
                    key={n.id}
                    onClick={() => {
                      const next = new URLSearchParams(params)
                      next.set('node', n.code)
                      setParams(next, { replace: true })
                    }}
                    style={{ paddingLeft: 10 + n.depth * 14 }}
                    type="button"
                  >
                    <span className="tree__label">{n.label}</span>
                  </button>
                ))
              : null}
          </div>
        </aside>

        <section className="card split-layout__main">
          <div className="card__head">
            <span>{nodeLabel ? `${nodeLabel} · 子级` : '全部菜单 · 顶级'}</span>
            <span className="muted">{rows.length} 项</span>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>标签</th>
                  <th>类型</th>
                  <th>Code</th>
                  <th>路径</th>
                  <th>权限码</th>
                  <th>排序</th>
                  <th>隐藏</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((n) => (
                  <tr key={n.id}>
                    <td className="cell-title">{n.label}</td>
                    <td>
                      <span className={'pill ' + TYPE_CLASS[n.menu_type]}>{TYPE_LABEL[n.menu_type]}</span>
                    </td>
                    <td>
                      <code>{n.code}</code>
                    </td>
                    <td>{n.path ? <code>{n.path}</code> : '—'}</td>
                    <td>{n.permission_code ? <code>{n.permission_code}</code> : <span className="muted">所有登录用户</span>}</td>
                    <td className="num">{n.sort_order}</td>
                    <td>{n.hidden ? '是' : '否'}</td>
                    <td>
                      <div className="row-actions">
                        <MenuAction code="menus-update">
                          <button
                            onClick={() => {
                              setEditError(null)
                              setDraft(toDraft(n))
                            }}
                            type="button"
                          >
                            编辑
                          </button>
                        </MenuAction>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && rows.length === 0 ? (
              <div className="empty-row">
                <strong>没有子级</strong>
                该节点没有下级菜单。
              </div>
            ) : null}
            {loading ? <div className="empty-row">加载中…</div> : null}
            {error ? <div className="empty-row">{error}</div> : null}
          </div>
        </section>
      </div>

      {draft ? (
        <div
          aria-label="编辑菜单"
          aria-modal="true"
          role="dialog"
          style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'rgb(16 24 40 / 0.45)', zIndex: 900 }}
          onClick={() => setDraft(null)}
        >
          <form className="card" onClick={(e) => e.stopPropagation()} onSubmit={(e) => void save(e)} style={{ padding: 24, maxWidth: 480, width: 'calc(100% - 32px)' }}>
            <h2 style={{ fontSize: 16, marginTop: 0 }}>
              编辑{TYPE_LABEL[draft.menu_type]} <code>{draft.code}</code>
            </h2>
            {editError ? <div className="login-error">{editError}</div> : null}
            <div className="field">
              <label htmlFor="m-label">标签</label>
              <input id="m-label" onChange={(e) => setDraft({ ...draft, label: e.target.value })} value={draft.label} />
            </div>
            {draft.menu_type === 'menu' ? (
              <div className="field">
                <label htmlFor="m-path">路径</label>
                <input id="m-path" onChange={(e) => setDraft({ ...draft, path: e.target.value })} value={draft.path} />
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="m-perm">权限码</label>
              <select id="m-perm" onChange={(e) => setDraft({ ...draft, permission_code: e.target.value })} value={draft.permission_code}>
                <option value="">所有登录用户（不限制）</option>
                {permissions.data?.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="m-sort">排序</label>
                <input id="m-sort" onChange={(e) => setDraft({ ...draft, sort_order: e.target.value })} type="number" value={draft.sort_order} />
              </div>
              <div className="field">
                <label htmlFor="m-hidden">隐藏</label>
                <label className="perm-item" htmlFor="m-hidden" style={{ marginTop: 6 }}>
                  <input
                    checked={draft.hidden}
                    id="m-hidden"
                    onChange={(e) => setDraft({ ...draft, hidden: e.target.checked })}
                    type="checkbox"
                  />
                  <span>{draft.hidden ? '隐藏（不显示）' : '显示'}</span>
                </label>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button className="btn" onClick={() => setDraft(null)} type="button">
                取消
              </button>
              <button className="btn btn--primary" disabled={busy} type="submit">
                保存
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  )
}
