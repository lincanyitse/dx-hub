import { useState, type FormEvent } from 'react'

import { type PostSeriesInput, type PostSeriesOut } from '@dx-hub/api'

import { useAuth } from '@/auth/useAuth'
import { CoverUpload } from '@/components/CoverUpload'
import { formatApiError } from '@/lib/errors'

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const EMPTY: PostSeriesInput = { slug: '', title: '', summary: '', cover_url: '', status: 'ongoing', sort_order: 0 }

interface Props {
  initial: PostSeriesOut | null
  onClose: () => void
  onSaved: (saved: PostSeriesOut) => void
}

/** 单个专栏的新建/编辑表单弹窗；专栏列表与文章关联管理在文章列表页完成。 */
export function SeriesDialog({ initial, onClose, onSaved }: Props) {
  const { client } = useAuth()
  const [draft, setDraft] = useState<PostSeriesInput>(
    initial
      ? {
          slug: initial.slug,
          title: initial.title,
          summary: initial.summary ?? '',
          cover_url: initial.cover_url ?? '',
          status: initial.status,
          sort_order: initial.sort_order,
        }
      : { ...EMPTY },
  )
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client) return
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
      const saved = initial ? await client.updateSeries(initial.id, payload) : await client.createSeries(payload)
      onSaved(saved)
    } catch (err) {
      setFormError(formatApiError(err, '保存失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div aria-label={initial ? '编辑专栏' : '新建专栏'} aria-modal="true" className="media-modal" role="dialog" onClick={onClose}>
      <div className="card media-modal__panel" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <form onSubmit={(e) => void save(e)}>
          <div className="media-modal__head">
            <h2>{initial ? '编辑专栏' : '新建专栏'}</h2>
          </div>

          {formError ? <div className="login-error">{formError}</div> : null}

          <div className="media-modal__body" style={{ display: 'grid', gap: 12 }}>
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
          </div>

          <div className="media-modal__foot" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button className="btn" onClick={onClose} type="button">
              取消
            </button>
            <button className="btn btn--primary" disabled={busy} type="submit">
              {busy ? '保存中…' : '保存专栏'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
