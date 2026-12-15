import { useState } from 'react'
import { Link } from 'react-router'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { EnabledPill } from '@/components/table'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

export function ResumesListPage() {
  const { client } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data, loading, reload } = useAsync(() => (client ? client.listResumes() : Promise.reject(new Error('未就绪'))), [client])

  async function makeDefault(id: number) {
    if (!client) return
    setBusy(true)
    setError(null)
    try {
      await client.setDefaultResume(id)
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '设置失败')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!client) return
    setBusy(true)
    setError(null)
    try {
      await client.deleteResume(id)
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">简历</h1>
          <p className="page-sub">公开站展示默认简历；非默认版本仅可通过独立链接访问。</p>
        </div>
        <div className="page-actions">
          <MenuAction code="resumes-create">
            <Link className="btn btn--primary" to="/resumes/new">
              + 新建简历
            </Link>
          </MenuAction>
        </div>
      </div>

      {error ? <div className="login-error">{error}</div> : null}

      <section className="card">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>名称</th>
                <th>语言 / 定位</th>
                <th>默认</th>
                <th>状态</th>
                <th>更新时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data?.map((r) => (
                <tr className={r.is_default ? 'is-highlight' : ''} key={r.id}>
                  <td className="cell-title">
                    <Link to={`/resumes/${r.id}`}>{r.name}</Link>
                  </td>
                  <td>
                    {r.language} · {r.headline}
                  </td>
                  <td>{r.is_default ? <span className="pill pill--default">默认</span> : '—'}</td>
                  <td>
                    <EnabledPill status="enabled" />
                  </td>
                  <td className="num">{fmtDateTime(r.updated_at)}</td>
                  <td>
                    <div className="row-actions">
                      <Link to={`/resumes/${r.id}`}>编辑</Link>
                      {r.is_default ? null : (
                        <MenuAction code="resumes-set-default">
                          <button disabled={busy} onClick={() => void makeDefault(r.id)} type="button">
                            设为默认
                          </button>
                        </MenuAction>
                      )}
                      {r.is_default ? null : (
                        <MenuAction code="resumes-delete">
                          <button className="danger" disabled={busy} onClick={() => void remove(r.id)} type="button">
                            删除
                          </button>
                        </MenuAction>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data && data.length === 0 ? (
            <div className="empty-row">
              <strong>还没有简历</strong>
              点击右上角「新建简历」创建第一份。
            </div>
          ) : null}
          {loading ? <div className="empty-row">加载中…</div> : null}
        </div>
      </section>
    </>
  )
}
