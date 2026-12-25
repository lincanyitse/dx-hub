import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'

import { ApiError, type Category, type MediaAsset, type PostCreate, type PostDetail, type PostSeriesOut, type PostUpdate, type Tag } from '@dx-hub/api'
import { toWechatHtml } from '@dx-hub/shared'

import { Can, MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { mediaMarkdown } from '@/components/media'
import { MediaPickerDialog } from '@/components/MediaPickerDialog'
import { PostPreview } from '@/components/PostPreview'
import { isoToLocalInput, localInputToIso } from '@/lib/format'

interface FormState {
  title: string
  slug: string
  body_md: string
  category_id: string
  series_id: string
  series_order: string
  status: 'draft' | 'published'
  published_at: string
  seo_title: string
  seo_description: string
  tag_ids: number[]
}

const EMPTY: FormState = {
  title: '',
  slug: '',
  body_md: '',
  category_id: '',
  series_id: '',
  series_order: '',
  status: 'draft',
  published_at: '',
  seo_title: '',
  seo_description: '',
  tag_ids: [],
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function fromDetail(p: PostDetail): FormState {
  return {
    title: p.title,
    slug: p.slug,
    body_md: p.body_md ?? '',
    category_id: p.category ? String(p.category.id) : '',
    series_id: p.series_id ? String(p.series_id) : '',
    series_order: p.series_order != null ? String(p.series_order) : '',
    status: p.status,
    published_at: isoToLocalInput(p.published_at),
    seo_title: p.seo_title ?? '',
    seo_description: p.seo_description ?? '',
    tag_ids: p.tags.map((t) => t.id),
  }
}

export function PostEditorPage() {
  const { client } = useAuth()
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const isNew = !id
  const urlSeriesId = Number(searchParams.get('series_id'))
  const initialSeriesId = isNew && Number.isInteger(urlSeriesId) && urlSeriesId > 0 ? String(urlSeriesId) : ''

  const [form, setForm] = useState<FormState>(() => ({ ...EMPTY, series_id: initialSeriesId }))
  const [tags, setTags] = useState<Tag[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [series, setSeries] = useState<PostSeriesOut[]>([])
  const [loading, setLoading] = useState(!isNew)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [copiedWechat, setCopiedWechat] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [pickingMedia, setPickingMedia] = useState(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!client) return
    void client
      .listTags()
      .then(setTags)
      .catch(() => setTags([]))
    void client
      .listCategories()
      .then(setCategories)
      .catch(() => setCategories([]))
    void client
      .listSeries()
      .then(setSeries)
      .catch(() => setSeries([]))
  }, [client])

  useEffect(() => {
    if (!client || isNew) return
    let cancelled = false
    setLoading(true)
    client
      .getPost(Number(id))
      .then((p) => {
        if (!cancelled) setForm(fromDetail(p))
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

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setSaved(false)
  }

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

  const counts = useMemo(() => ({ title: form.seo_title.length, desc: form.seo_description.length }), [form.seo_title, form.seo_description])

  async function submit(e: FormEvent, status?: 'draft' | 'published') {
    e.preventDefault()
    if (!client) return

    const errs: Record<string, string> = {}
    if (!form.title.trim()) errs.title = '标题不能为空'
    if (!SLUG_RE.test(form.slug.trim())) errs.slug = 'slug 只能是小写字母、数字与连字符'
    if (status === 'published' && !form.category_id) errs.category_id = '发布前必须选择分类'
    if (form.seo_title.length > 70) errs.seo_title = '不超过 70 字'
    if (form.seo_description.length > 160) errs.seo_description = '不超过 160 字'
    setFieldErrors(errs)
    if (Object.keys(errs).length) return

    const seriesIdNum = form.series_id ? Number(form.series_id) : null
    const orderField: { series_order?: number | null } = !seriesIdNum
      ? { series_order: null }
      : form.series_order
        ? { series_order: Number(form.series_order) }
        : isNew
          ? {} // 新建留空：省略该字段，由后端自动排到专栏末尾
          : { series_order: null }

    const payload: PostCreate = {
      title: form.title.trim(),
      slug: form.slug.trim(),
      body_md: form.body_md || null,
      category_id: form.category_id ? Number(form.category_id) : null,
      series_id: seriesIdNum,
      ...orderField,
      status: status ?? form.status,
      published_at: localInputToIso(form.published_at),
      seo_title: form.seo_title.trim() || null,
      seo_description: form.seo_description.trim() || null,
      tag_ids: form.tag_ids,
    }

    setBusy(true)
    setError(null)
    try {
      if (isNew) {
        const created = await client.createPost(payload)
        navigate(`/posts/${created.id}`, { replace: true })
        return
      }
      const updated = await client.updatePost(Number(id), payload as PostUpdate)
      setForm(fromDetail(updated))
      setSaved(true)
    } catch (err) {
      if (err instanceof ApiError && err.issues.length) {
        const mapped: Record<string, string> = {}
        for (const issue of err.issues) mapped[String(issue.loc[issue.loc.length - 1])] = issue.msg
        setFieldErrors(mapped)
      } else {
        setError(err instanceof Error ? err.message : '保存失败')
      }
    } finally {
      setBusy(false)
    }
  }

  async function copyForWechat() {
    const html = toWechatHtml(form.body_md)
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([form.body_md], { type: 'text/plain' }),
          }),
        ])
      } else {
        await navigator.clipboard.writeText(form.body_md)
      }
      setCopiedWechat(true)
      window.setTimeout(() => setCopiedWechat(false), 3000)
    } catch {
      setError('复制失败，请检查浏览器剪贴板权限')
    }
  }

  async function remove() {
    if (!client || isNew) return
    setBusy(true)
    try {
      await client.deletePost(Number(id))
      navigate('/posts', { replace: true })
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
          <h1 className="page-title">{isNew ? '新建文章' : '编辑文章'}</h1>
          <p className="page-sub">
            <Link to="/posts">← 返回博客列表</Link>
            {saved ? (
              <span className="muted" style={{ marginLeft: 12 }}>
                已保存
              </span>
            ) : null}
          </p>
        </div>
        <div className="page-actions">
          <MenuAction code="blog-preview">
            <button className="btn" onClick={() => setPreviewing(true)} type="button">
              预览
            </button>
            <button className="btn" onClick={() => void copyForWechat()} title="复制为内联样式 HTML，可直接粘贴到公众号后台；正文外链建议放到「阅读原文」" type="button">
              {copiedWechat ? '已复制 ✓' : '复制公众号格式'}
            </button>
          </MenuAction>
          <MenuAction code="blog-save">
            <button className="btn" disabled={busy} onClick={(e) => void submit(e, 'draft')} type="button">
              存草稿
            </button>
          </MenuAction>
          <MenuAction code="blog-publish">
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
                {fieldErrors.slug ? <span className="hint field-error">{fieldErrors.slug}</span> : <span className="hint">公开地址：/blog/{form.slug || '…'}</span>}
              </div>
              <div className="field">
                <label htmlFor="published">定时解锁（到点后公开可见）</label>
                <input id="published" onChange={(e) => set('published_at', e.target.value)} type="datetime-local" value={form.published_at} />
                <span className="hint">留空则发布时立即公开；未来时间在到点前仅后台可见。</span>
              </div>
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
              <textarea
                id="body"
                onChange={(e) => set('body_md', e.target.value)}
                ref={bodyRef}
                style={{ minHeight: 320, fontFamily: 'var(--font-mono, monospace)' }}
                value={form.body_md}
              />
            </div>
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
              <label htmlFor="category">分类</label>
              <select id="category" onChange={(e) => set('category_id', e.target.value)} value={form.category_id}>
                <option value="">未分类</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {fieldErrors.category_id ? <span className="hint field-error">{fieldErrors.category_id}</span> : null}
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <span>专栏 / 章节</span>
            </div>
            <div className="card__body">
              <label htmlFor="series">所属专栏</label>
              <select
                id="series"
                onChange={(e) => setForm((f) => ({ ...f, series_id: e.target.value, series_order: e.target.value ? f.series_order : '' }))}
                value={form.series_id}
              >
                <option value="">不属于专栏</option>
                {series.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              {form.series_id ? (
                <>
                  <label htmlFor="series-order">章节序号（新建时留空自动排最后）</label>
                  <input id="series-order" min={1} onChange={(e) => set('series_order', e.target.value)} placeholder="如 1、2、3…" type="number" value={form.series_order} />
                </>
              ) : null}
              <span className="hint">专栏文章在公开站按章节序号正序切换上一章/下一章。</span>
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
              <label htmlFor="seo-title">Title（{counts.title}/70）</label>
              <input id="seo-title" onChange={(e) => set('seo_title', e.target.value)} value={form.seo_title} />
              <label htmlFor="seo-desc">Meta 描述（{counts.desc}/160）</label>
              <input id="seo-desc" onChange={(e) => set('seo_description', e.target.value)} value={form.seo_description} />
            </div>
          </section>

          <MenuAction code="blog-retract">
            {isNew ? null : (
              <section className="card">
                <div className="card__body">
                  <button className="btn btn--danger" onClick={() => setConfirmDelete(true)} type="button">
                    删除文章
                  </button>
                </div>
              </section>
            )}
          </MenuAction>
        </aside>
      </div>

      <PostPreview
        bodyMd={form.body_md}
        categoryName={categories.find((c) => String(c.id) === form.category_id)?.name ?? null}
        onClose={() => setPreviewing(false)}
        open={previewing}
        publishedAt={form.published_at}
        tags={tags.filter((t) => form.tag_ids.includes(t.id)).map((t) => t.name)}
        title={form.title.trim()}
      />

      <ConfirmDialog busy={busy} message="删除后无法恢复。" onCancel={() => setConfirmDelete(false)} onConfirm={() => void remove()} open={confirmDelete} title="删除这篇文章？" />
      <MediaPickerDialog onClose={() => setPickingMedia(false)} onSelect={insertMedia} open={pickingMedia} title="插入媒体到正文" />
    </form>
  )
}
