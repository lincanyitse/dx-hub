import { Link, useSearchParams } from 'react-router'

import type { MenuNode } from '@dx-hub/api'

import { useAuth } from '@/auth/useAuth'
import { useAsync } from '@/lib/useAsync'

const TYPE_LABEL = { directory: '目录', menu: '菜单', button: '按钮' }
const TYPE_CLASS = { directory: 'pill--draft', menu: 'pill--published', button: '' }

// Tree stops at menu level; buttons only ever appear in the right-hand table.
function flatten(nodes: MenuNode[], depth = 0, out: (MenuNode & { depth: number })[] = []) {
  for (const n of nodes) {
    if (n.menu_type === 'button') continue
    out.push({ ...n, depth })
    flatten(n.children ?? [], depth + 1, out)
  }
  return out
}

export function MenusPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const selected = params.get('node')

  const { data, loading, error } = useAsync(() => (client ? client.listMenus() : Promise.reject(new Error('未就绪'))), [client])

  // Table shows one level: top-level by default, or the selected node's children.
  const rows = (() => {
    if (!data) return []
    if (!selected) return data.items.map((n) => ({ ...n, depth: 0 }))
    const found = (function walk(nodes: MenuNode[]): MenuNode | null {
      for (const n of nodes) {
        if (n.code === selected) return n
        const hit = walk(n.children ?? [])
        if (hit) return hit
      }
      return null
    })(data.items)
    return (found?.children ?? []).map((n) => ({ ...n, depth: 0 }))
  })()

  const nodeLabel = selected
    ? (function walk(nodes: MenuNode[]): string | null {
        for (const n of nodes) {
          if (n.code === selected) return n.label
          const hit = walk(n.children ?? [])
          if (hit) return hit
        }
        return null
      })(data?.items ?? [])
    : null

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">菜单</h1>
          <p className="page-sub">导航由菜单树驱动；隐藏的菜单不出现在导航中。</p>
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
                    <td>{n.permission_code ? <code>{n.permission_code}</code> : '—'}</td>
                    <td className="num">{n.sort_order}</td>
                    <td>{n.hidden ? '是' : '否'}</td>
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

      <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>
        本轮只做只读浏览；菜单增删改的契约已就绪（
        <Link to="/system/users">查看契约占位</Link>），React 表单待后续迭代。
      </p>
    </>
  )
}
