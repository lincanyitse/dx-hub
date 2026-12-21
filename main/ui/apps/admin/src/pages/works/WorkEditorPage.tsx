import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { ApiError, type MediaAsset, type Tag, type WorkCreate, type WorkDetail, type WorkGalleryItem, type WorkUpdate } from '@dx-hub/api'

import { Can, MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { CoverUpload } from '@/components/CoverUpload'
import { mediaMarkdown } from '@/components/media'
import { MediaPickerDialog } from '@/components/MediaPickerDialog'
import { WorkGalleryEditor } from '@/components/WorkGalleryEditor'
import { isoToLocalInput, localInputToIso } from '@/lib/format'

interface FormState {
  title: string
  slug: string
  summary: string
  body_md: string
  cover_url: string
  gallery: WorkGalleryItem[]
  year: string
  role: string
  tech_stack: string
  period: string
  external_url: string
  status: 'draft' | 'published'
  sort_order: string
  published_at: string
  seo_title: string
  seo_description: string
  tag_ids: number[]
}

const EMPTY: FormState = {
  title: '',
  slug: '',
  summary: '',
  body_md: '',
  cover_url: '',
  gallery: [],
  year: '',
  role: '',
  tech_stack: '',
  period: '',
  external_url: '',
  status: 'draft',
  sort_order: '0',
  published_at: '',
  seo_title: '',
  seo_description: '',
  tag_ids: [],
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function fromDetail(w: WorkDetail): FormState {
  return {
    title: w.title,
    slug: w.slug,
    summary: w.summary ?? '',
    body_md: w.body_md ?? '',
    cover_url: w.cover_url ?? '',
    gallery: (w.gallery ?? []).map((g) => ({ url: g.url, alt: g.alt ?? '' })),
    year: w.year == null ? '' : String(w.year),
    role: w.role ?? '',
    tech_stack: (w.tech_stack ?? []).join(', '),
    period: w.period ?? '',
    external_url: w.external_url ?? '',
    status: w.status,
    sort_order: String(w.sort_order),
    published_at: isoToLocalInput(w.published_at),
    seo_title: w.seo_title ?? '',
    seo_description: w.seo_description ?? '',
    tag_ids: w.tags.map((t) => t.id),
  }
}

function toPayload(f: FormState): WorkCreate {
  return {
    title: f.title.trim(),
    slug: f.slug.trim(),
    summary: f.summary.trim() || null,
    body_md: f.body_md || null,
    cover_url: f.cover_url.trim() || null,
    gallery: f.gallery,
    year: f.year ? Number(f.year) : null,
    role: f.role.trim() || null,
    tech_stack: f.tech_stack
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    period: f.period.trim() || null,
    external_url: f.external_url.trim() || null,
    status: f.status,
    sort_order: f.sort_order ? Number(f.sort_order) : 0,
    published_at: localInputToIso(f.published_at),
    seo_title: f.seo_title.trim() || null,
    seo_description: f.seo_description.trim() || null,
    tag_ids: f.tag_ids,
  }
}

export function WorkEditorPage() {
  const { client } = useAuth()
  const { id } = useParams()
  const navigate = useNavigate()
  const isNew = !id

  const [form, setForm] = useState<FormState>(EMPTY)
  const [tags, setTags] = useState<Tag[]>([])
  const [loading, setLoading] = useState(!isNew)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [pickingMedia, setPickingMedia] = useState(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!client) return
    void client
      .listTags()
      .then(setTags)
      .catch(() => setTags([]))
  }, [client])

  useEffect(() => {
    if (!client || isNew) return
    let cancelled = false
    setLoading(true)
    client
      .getWork(Number(id))
      .then((w) => {
        if (!cancelled) setForm(fromDetail(w))
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : '加载失败')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [client, id, isNew])

  const set = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setSaved(false)
  }, [])

  const insertMedia = (asset: MediaAsset) => {
    const snippet = mediaMarkdown(asset)
    const el = bodyRef.current
    const start = el?.selectionStart ?? form.body_md.length
    const end = el?.selectionEnd ?? form.body_md.length
    const before = form.body_md.slice(0, start)
    const after = form.body_md.slice(end)
    const prefix = before && !before.endsWith('\n') ? '\n\n' : ''
    const suffix = after && !after.startsWith('\n') ? '\n\n' : ''
    const inserted = `${prefix}${snippet}${suffix}`
    const nextPos = start + inserted.length
    set('body_md', before + inserted + after)
    setPickingMedia(false)
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(nextPos, nextPos)
    })
  }

  const seoCounts = useMemo(() => ({ title: form.seo_title.length, desc: form.seo_description.length }), [form.seo_title, form.seo_description])

  async function submit(e: FormEvent, status?: 'draft' | 'published') {
    e.preventDefault()
    if (!client) return

    const errs: Record<string, string> = {}
    if (!form.title.trim()) errs.title = '标题不能为空'
    if (!SLUG_RE.test(form.slug.trim())) errs.slug = 'slug 只能是小写字母、数字与连字符'
    if (form.seo_title.length > 70) errs.seo_title = '不超过 70 字'
    if (form.seo_description.length > 160) errs.seo_description = '不超过 160 字'
    setFieldErrors(errs)
    if (Object.keys(errs).length) return

    const payload = { ...toPayload(form), ...(status ? { status } : {}) }
    setBusy(true)
    setError(null)
    try {
      if (isNew) {
        const created = await client.createWork(payload)
        navigate(`/works/${created.id}`, { replace: true })
        return
      }
      const updated = await client.updateWork(Number(id), payload as WorkUpdate)
      setForm(fromDetail(updated))
      setSaved(true)
    } catch (err) {
      if (err instanceof ApiError && err.issues.length) {
        const mapped: Record<string, string> = {}
        for (const issue of err.issues) {
          const key = String(issue.loc[issue.loc.length - 1])
          mapped[key] = issue.msg
        }
        setFieldErrors(mapped)
      } else {
        setError(err instanceof Error ? err.message : '保存失败')
      }
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!client || isNew) return
    setBusy(true)
    try {
      await client.deleteWork(Number(id))
      navigate('/works', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
      setConfirmDelete(false)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="empty-row">加载中…</div>

  return (
    <form onSubmit={(e) => void submit(e)}>
      <div className="page-head">
        <div>
          <h1 className="page-title">{isNew ? '新建作品' : '编辑作品'}</h1>
          <p className="page-sub">
            <Link to="/works">← 返回作品列表</Link>
            {saved ? (
              <span className="muted" style={{ marginLeft: 12 }}>
                已保存
              </span>
            ) : null}
          </p>
        </div>
        <div className="page-actions">
          <MenuAction code={isNew ? 'works-create' : 'works-update'}>
            <button className="btn" disabled={busy} onClick={(e) => void submit(e, 'draft')} type="button">
              存草稿
            </button>
            <button className="btn btn--primary" disabled={busy} onClick={(e) => void submit(e, 'published')} type="button">
              发布
            </button>
          </MenuAction>
        </div>
      </div>

      {error ? <div className="login-error">{error}</div> : null}

      <div className="form-grid">
        <section className="card">
          <div className="card__body">
            <div className="field">
              <label htmlFor="title">标题</label>
              <input id="title" onChange={(e) => set('title', e.target.value)} value={form.title} />
              {fieldErrors.title ? <span className="hint field-error">{fieldErrors.title}</span> : null}
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="slug">Slug</label>
                <input id="slug" onChange={(e) => set('slug', e.target.value)} value={form.slug} />
                {fieldErrors.slug ? <span className="hint field-error">{fieldErrors.slug}</span> : <span className="hint">公开地址：/works/{form.slug || '…'}</span>}
              </div>
              <div className="field">
                <label htmlFor="year">年份</label>
                <input id="year" onChange={(e) => set('year', e.target.value)} value={form.year} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="summary">一句话摘要</label>
              <input id="summary" onChange={(e) => set('summary', e.target.value)} value={form.summary} />
            </div>
            <div className="field">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <label htmlFor="body">正文（Markdown）</label>
                <Can code="media:read">
                  <button className="btn" onClick={() => setPickingMedia(true)} type="button">
                    插入媒体
                  </button>
                </Can>
              </div>
              <textarea id="body" onChange={(e) => set('body_md', e.target.value)} ref={bodyRef} style={{ minHeight: 220 }} value={form.body_md} />
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="role">角色</label>
                <input id="role" onChange={(e) => set('role', e.target.value)} value={form.role} />
              </div>
              <div className="field">
                <label htmlFor="period">时间</label>
                <input id="period" onChange={(e) => set('period', e.target.value)} value={form.period} />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="tech">技术栈（逗号分隔）</label>
                <input id="tech" onChange={(e) => set('tech_stack', e.target.value)} value={form.tech_stack} />
              </div>
              <div className="field">
                <label htmlFor="link">外链</label>
                <input id="link" onChange={(e) => set('external_url', e.target.value)} value={form.external_url} />
              </div>
            </div>
            <CoverUpload onChange={(url) => set('cover_url', url)} value={form.cover_url} />
            <WorkGalleryEditor onChange={(items) => set('gallery', items)} value={form.gallery} />
          </div>
        </section>

        <aside className="rail">
          <section className="card">
            <div className="card__head">
              <span>发布设置</span>
            </div>
            <div className="card__body">
              <label htmlFor="status">状态</label>
              <select id="status" onChange={(e) => set('status', e.target.value as FormState['status'])} value={form.status}>
                <option value="draft">草稿</option>
                <option value="published">已发布</option>
              </select>
              <label htmlFor="sort">排序</label>
              <input id="sort" onChange={(e) => set('sort_order', e.target.value)} value={form.sort_order} />
              <label htmlFor="published">发布时间</label>
              <input id="published" onChange={(e) => set('published_at', e.target.value)} type="datetime-local" value={form.published_at} />
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <span>标签</span>
            </div>
            <div className="card__body">
              {tags.map((t) => (
                <label className="perm-item" key={t.id} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                  <input
                    checked={form.tag_ids.includes(t.id)}
                    onChange={(e) => set('tag_ids', e.target.checked ? [...form.tag_ids, t.id] : form.tag_ids.filter((x) => x !== t.id))}
                    type="checkbox"
                  />
                  <span>{t.name}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <span>SEO</span>
            </div>
            <div className="card__body">
              <label htmlFor="seo-title">Title（{seoCounts.title}/70）</label>
              <input id="seo-title" onChange={(e) => set('seo_title', e.target.value)} value={form.seo_title} />
              <label htmlFor="seo-desc">Meta 描述（{seoCounts.desc}/160）</label>
              <input id="seo-desc" onChange={(e) => set('seo_description', e.target.value)} value={form.seo_description} />
            </div>
          </section>

          <MenuAction code="works-delete">
            {isNew ? null : (
              <section className="card">
                <div className="card__body">
                  <button className="btn btn--danger" onClick={() => setConfirmDelete(true)} type="button">
                    删除作品
                  </button>
                </div>
              </section>
            )}
          </MenuAction>
        </aside>
      </div>

      {confirmDelete ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="确认删除"
          style={{
            position: 'fixed',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            background: 'rgb(16 24 40 / 0.45)',
            zIndex: 900,
          }}
        >
          <div className="card" style={{ padding: 24, maxWidth: 400, width: 'calc(100% - 32px)', boxShadow: 'var(--shadow-lg)' }}>
            <h2 style={{ fontSize: 16, marginTop: 0 }}>删除这条作品？</h2>
            <p className="muted">删除后无法恢复。</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setConfirmDelete(false)} type="button">
                取消
              </button>
              <button className="btn btn--danger" disabled={busy} onClick={() => void remove()} type="button">
                确认删除
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <MediaPickerDialog onClose={() => setPickingMedia(false)} onSelect={insertMedia} open={pickingMedia} title="插入媒体到正文" />
    </form>
  )
}
