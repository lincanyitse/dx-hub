import { useState } from 'react'
import { Link, useParams } from 'react-router'

import { ApiError, type InquiryStatus } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { InquiryPill } from '@/components/table'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

const STATUS_OPTIONS: { value: InquiryStatus; label: string }[] = [
  { value: 'new', label: '新' },
  { value: 'following', label: '跟进' },
  { value: 'won', label: '成交' },
  { value: 'closed', label: '关闭' },
]

export function InquiryDetailPage() {
  const { client } = useAuth()
  const { id } = useParams()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const { data, loading, reload } = useAsync(() => (client ? client.getInquiry(Number(id)) : Promise.reject(new Error('未就绪'))), [client, id])

  async function changeStatus(status: InquiryStatus) {
    if (!client || !data) return
    setBusy(true)
    setError(null)
    try {
      await client.updateInquiry(data.id, { status })
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新失败')
    } finally {
      setBusy(false)
    }
  }

  async function addNote() {
    if (!client || !data || !note.trim()) return
    setBusy(true)
    setError(null)
    try {
      await client.addInquiryNote(data.id, note.trim())
      setNote('')
      reload()
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : '添加备注失败')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="empty-row">加载中…</div>
  if (!data) return <div className="empty-row">询盘不存在</div>

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{data.name} 的询盘</h1>
          <p className="page-sub">
            <Link to="/inquiries">← 返回询盘列表</Link> · 提交于 {fmtDateTime(data.created_at)}
          </p>
        </div>
        <div className="page-actions">
          <InquiryPill status={data.status} />
          <MenuAction code="inquiry-update">
            <select
              aria-label="询盘状态"
              disabled={busy}
              onChange={(e) => void changeStatus(e.target.value as InquiryStatus)}
              style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '7px 10px', background: 'var(--surface)' }}
              value={data.status}
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </MenuAction>
        </div>
      </div>

      {error ? <div className="login-error">{error}</div> : null}

      <div className="detail-grid">
        <section className="card">
          <div className="card__head">
            <span>询盘内容</span>
          </div>
          <div className="card__body">
            <table className="data" style={{ marginBottom: 16 }}>
              <tbody>
                <tr>
                  <th style={{ width: 100 }}>邮箱</th>
                  <td>{data.email}</td>
                </tr>
                <tr>
                  <th>项目类型</th>
                  <td>{data.project_type}</td>
                </tr>
                <tr>
                  <th>预算</th>
                  <td>{data.budget}</td>
                </tr>
              </tbody>
            </table>
            <p className="message-block">{data.message}</p>
          </div>
        </section>

        <section className="card">
          <div className="card__head">
            <span>备注</span>
          </div>
          <div className="card__body">
            <ul className="timeline">
              {data.notes.map((n) => (
                <li key={n.id}>
                  <span className="when">{fmtDateTime(n.created_at)}</span>
                  <p>{n.body}</p>
                </li>
              ))}
            </ul>
            <MenuAction code="inquiry-update">
              <div className="field" style={{ marginTop: 8 }}>
                <label htmlFor="note">添加备注</label>
                <textarea id="note" onChange={(e) => setNote(e.target.value)} placeholder="记录沟通结果……" value={note} />
              </div>
              <button className="btn btn--primary" disabled={busy || !note.trim()} onClick={() => void addNote()} type="button">
                保存备注
              </button>
            </MenuAction>
          </div>
        </section>
      </div>
    </>
  )
}
