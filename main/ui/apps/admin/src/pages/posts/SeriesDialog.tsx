import { useState, type FormEvent } from 'react'

import { ApiError, type PostSeriesInput, type PostSeriesOut } from '@dx-hub/api'

import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { CoverUpload } from '@/components/CoverUpload'
import { formatApiError } from '@/lib/errors'
import { useAsync } from '@/lib/useAsync'

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const EMPTY: PostSeriesInput = { slug: '', title: '', summary: '', cover_url: '', status: 'ongoing', sort_order: 0 }

export function SeriesDialog({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const { client } = useAuth()
  const { data, loading, error, reload } = useAsync(() => (client ? client.listSeries() : Promise.resolve([])), [client])
  const [draft, setDraft] = useState<(PostSeriesInput & { id?: number }) | null>(null)
  const [deleting, setDeleting] = useState<PostSeriesOut | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client || !draft) return
    if (!draft.title.trim() || !SLUG_RE.test(draft.slug.trim())) {
      setFormError('请填写专栏名称，slug 只能是小写字母、数字与连字符')
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      const payload: PostSeriesInput = {
        slug: draft.slug.trim(),
        title: draft.title.trim(),
        summary: draft.summary?.trim() || null,
        cover_url: draft.cover_url?.trim() || null,
        status: draft.status,
        sort_order: Number(draft.sort_order) || 0,
      }
      if (draft.id) await client.updateSeries(draft.id, payload)
      else await client.createSeries(payload)
      setDraft(null)
      reload()
      onChanged()
    } catch (err) {
      setFormError(formatApiError(err, '保存失败'))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!client || !deleting) return
    setBusy(true)
    try {
      await client.deleteSeries(deleting.id)
      setDeleting(null)
      if (draft?.id === deleting.id) setDraft(null)
      reload()
      onChanged()
    } catch (err) {
      setFormError(err instanceof ApiError ? err.detail : '删除失败')
      setDeleting(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div aria-label="专栏管理" aria-modal="true" className="media-modal" role="dialog" onClick={onClose}>
      <div className="card media-modal__panel" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
        <div className="media-modal__head">
          <h2>专栏管理</h2>
          <button
            className="btn btn--primary"
            onClick={() => {
              setDraft({ ...EMPTY })
              setFormError(null)
            }}
            type="button"
          >
            + 新建专栏
          </button>
        </div>

        {error ? <div className="login-error">{error}</div> : null}
        {formError ? <div className="login-error">{formError}</div> : null}

        <div className="media-modal__body">
          {loading ? <div className="empty-row">加载中…</div> : null}
          {!loading && data?.length === 0 ? <div className="empty-row">还没有专栏，可创建小说或系列专栏。</div> : null}
          {data && data.length > 0 ? (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>专栏</th>
                    <th>slug</th>
                    <th>状态</th>
                    <th>章节数</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((s) => (
                    <tr key={s.id}>
                      <td className="cell-title">{s.title}</td>
                      <td>
                        <code>{s.slug}</code>
                      </td>
                      <td>{s.status === 'completed' ? '已完结' : '连载中'}</td>
                      <td className="num">{s.post_count}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            onClick={() => {
                              setDraft({
                                id: s.id,
                                slug: s.slug,
                                title: s.title,
                                summary: s.summary ?? '',
                                cover_url: s.cover_url ?? '',
                                status: s.status,
                                sort_order: s.sort_order,
                              })
                              setFormError(null)
                            }}
                            type="button"
                          >
                            编辑
                          </button>
                          <button className="is-danger" onClick={() => setDeleting(s)} type="button">
                            删除
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {draft ? (
            <form className="card" onSubmit={(e) => void save(e)} style={{ marginTop: 16, padding: 16, background: 'var(--surface-muted)' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 14 }}>{draft.id ? '编辑专栏' : '新建专栏'}</h3>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="series-title">专栏名称</label>
                  <input id="series-title" onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="如：末日文" value={draft.title} />
                </div>
                <div className="field">
                  <label htmlFor="series-slug">Slug</label>
                  <input id="series-slug" onChange={(e) => setDraft({ ...draft, slug: e.target.value })} placeholder="如：apocalypse" value={draft.slug} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="series-summary">简介</label>
                <textarea id="series-summary" onChange={(e) => setDraft({ ...draft, summary: e.target.value })} rows={2} value={draft.summary ?? ''} />
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="series-status">状态</label>
                  <select id="series-status" onChange={(e) => setDraft({ ...draft, status: e.target.value as 'ongoing' | 'completed' })} value={draft.status}>
                    <option value="ongoing">连载中</option>
                    <option value="completed">已完结</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="series-order">排序（小的在前）</label>
                  <input id="series-order" onChange={(e) => setDraft({ ...draft, sort_order: Number(e.target.value) })} type="number" value={draft.sort_order} />
                </div>
              </div>
              <CoverUpload value={draft.cover_url ?? ''} onChange={(url) => setDraft({ ...draft, cover_url: url })} />
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
                <button className="btn" onClick={() => setDraft(null)} type="button">
                  取消
                </button>
                <button className="btn btn--primary" disabled={busy} type="submit">
                  保存专栏
                </button>
              </div>
            </form>
          ) : null}
        </div>

        <div className="media-modal__foot" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose} type="button">
            关闭
          </button>
        </div>
      </div>

      <ConfirmDialog
        busy={busy}
        message="只会删除专栏本身并解除文章关联，文章不会被删除。"
        onCancel={() => setDeleting(null)}
        onConfirm={() => void remove()}
        open={Boolean(deleting)}
        title={`删除专栏「${deleting?.title ?? ''}」？`}
      />
    </div>
  )
}
