import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { ApiError, type ResumeCreate, type ResumeExperience, type ResumeLanguage } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'

interface FormState {
  slug: string
  name: string
  full_name: string
  headline: string
  language: ResumeLanguage
  email: string
  location: string
  summary: string
  skills: string
  experiences: ResumeExperience[]
  educationText: string
  pdf_url: string
}

const EMPTY: FormState = {
  slug: '',
  name: '',
  full_name: '',
  headline: '',
  language: 'zh-CN',
  email: '',
  location: '',
  summary: '',
  skills: '',
  experiences: [],
  educationText: '',
  pdf_url: '',
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function ResumeEditorPage() {
  const { client } = useAuth()
  const { id } = useParams()
  const navigate = useNavigate()
  const isNew = !id

  const [form, setForm] = useState<FormState>(EMPTY)
  const [isDefault, setIsDefault] = useState(false)
  const [loading, setLoading] = useState(!isNew)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!client || isNew) return
    let cancelled = false
    setLoading(true)
    client
      .getResume(Number(id))
      .then((r) => {
        if (cancelled) return
        setIsDefault(r.is_default)
        setForm({
          slug: r.slug,
          name: r.name,
          full_name: r.full_name,
          headline: r.headline,
          language: r.language,
          email: r.email,
          location: r.location ?? '',
          summary: r.summary ?? '',
          skills: (r.content.skills ?? []).join(', '),
          experiences: r.content.experiences ?? [],
          educationText: (r.content.education ?? []).map((e) => `${e.period} | ${e.degree} | ${e.school ?? ''}`).join('\n'),
          pdf_url: r.pdf_url ?? '',
        })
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

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!client) return

    const errs: Record<string, string> = {}
    if (!form.name.trim()) errs.name = '名称不能为空'
    if (!SLUG_RE.test(form.slug.trim())) errs.slug = 'slug 只能是小写字母、数字与连字符'
    if (!form.full_name.trim()) errs.full_name = '姓名不能为空'
    if (!form.headline.trim()) errs.headline = '头衔不能为空'
    if (!form.email.includes('@')) errs.email = '邮箱格式不正确'
    setFieldErrors(errs)
    if (Object.keys(errs).length) return

    const education = form.educationText
      .split('\n')
      .map((line) => line.split('|').map((s) => s.trim()))
      .filter((parts) => parts[0])
      .map(([period, degree, school]) => ({ period, degree, school: school || null }))

    const payload: ResumeCreate = {
      slug: form.slug.trim(),
      name: form.name.trim(),
      full_name: form.full_name.trim(),
      headline: form.headline.trim(),
      language: form.language,
      email: form.email.trim(),
      location: form.location.trim() || null,
      summary: form.summary.trim() || null,
      pdf_url: form.pdf_url.trim() || null,
      content: {
        skills: form.skills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        experiences: form.experiences,
        education,
      },
    }

    setBusy(true)
    setError(null)
    try {
      if (isNew) {
        const created = await client.createResume(payload)
        navigate(`/resumes/${created.id}`, { replace: true })
        return
      }
      await client.updateResume(Number(id), payload)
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

  function addExperience() {
    set('experiences', [...form.experiences, { period: '', role: '', org: null, highlights: [] }])
  }

  function updateExperience(index: number, patch: Partial<ResumeExperience>) {
    set(
      'experiences',
      form.experiences.map((e, i) => (i === index ? { ...e, ...patch } : e)),
    )
  }

  function removeExperience(index: number) {
    set(
      'experiences',
      form.experiences.filter((_, i) => i !== index),
    )
  }

  if (loading) return <div className="empty-row">加载中…</div>

  return (
    <form onSubmit={(e) => void submit(e)}>
      <div className="page-head">
        <div>
          <h1 className="page-title">{isNew ? '新建简历' : form.name || '编辑简历'}</h1>
          <p className="page-sub">
            <Link to="/resumes">← 返回简历列表</Link>
            {isDefault ? (
              <span className="pill pill--default" style={{ marginLeft: 12 }}>
                默认
              </span>
            ) : null}
            {saved ? (
              <span className="muted" style={{ marginLeft: 12 }}>
                已保存
              </span>
            ) : null}
          </p>
        </div>
        <div className="page-actions">
          <MenuAction code={isNew ? 'resumes-create' : 'resumes-update'}>
            <Link className="btn" to="/resumes">
              取消
            </Link>
            <button className="btn btn--primary" disabled={busy} type="submit">
              保存
            </button>
          </MenuAction>
        </div>
      </div>

      {error ? <div className="login-error">{error}</div> : null}

      <section className="card">
        <div className="card__body">
          <div className="field-row">
            <div className="field">
              <label htmlFor="name">内部名称</label>
              <input id="name" onChange={(e) => set('name', e.target.value)} value={form.name} />
              {fieldErrors.name ? <span className="hint field-error">{fieldErrors.name}</span> : null}
            </div>
            <div className="field">
              <label htmlFor="slug">Slug</label>
              <input id="slug" onChange={(e) => set('slug', e.target.value)} value={form.slug} />
              {fieldErrors.slug ? (
                <span className="hint field-error">{fieldErrors.slug}</span>
              ) : (
                <span className="hint">默认简历对外地址 /resume；其余 /resume/{form.slug || '…'}</span>
              )}
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="full_name">姓名</label>
              <input id="full_name" onChange={(e) => set('full_name', e.target.value)} value={form.full_name} />
              {fieldErrors.full_name ? <span className="hint field-error">{fieldErrors.full_name}</span> : null}
            </div>
            <div className="field">
              <label htmlFor="headline">头衔</label>
              <input id="headline" onChange={(e) => set('headline', e.target.value)} value={form.headline} />
              {fieldErrors.headline ? <span className="hint field-error">{fieldErrors.headline}</span> : null}
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="email">邮箱</label>
              <input id="email" onChange={(e) => set('email', e.target.value)} value={form.email} />
              {fieldErrors.email ? <span className="hint field-error">{fieldErrors.email}</span> : null}
            </div>
            <div className="field">
              <label htmlFor="location">城市</label>
              <input id="location" onChange={(e) => set('location', e.target.value)} value={form.location} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="language">语言</label>
              <select id="language" onChange={(e) => set('language', e.target.value as ResumeLanguage)} value={form.language}>
                <option value="zh-CN">中文</option>
                <option value="en">English</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="pdf">PDF 地址</label>
              <input id="pdf" onChange={(e) => set('pdf_url', e.target.value)} placeholder="https://" value={form.pdf_url} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="summary">简介</label>
            <textarea id="summary" onChange={(e) => set('summary', e.target.value)} style={{ minHeight: 100 }} value={form.summary} />
          </div>
          <div className="field">
            <label htmlFor="skills">技能（逗号分隔）</label>
            <input id="skills" onChange={(e) => set('skills', e.target.value)} value={form.skills} />
          </div>
        </div>
      </section>

      <div className="section-list" style={{ marginTop: 20 }}>
        {form.experiences.map((exp, i) => (
          <section className="section-item" key={i}>
            <div className="section-item__head">
              <span className="handle" aria-hidden="true">
                ⠿
              </span>
              经历 {i + 1}
              <span className="spacer" />
              <button className="btn btn--sm" onClick={() => removeExperience(i)} type="button">
                删除
              </button>
            </div>
            <div className="card__body">
              <div className="field-row">
                <div className="field">
                  <label>时间段</label>
                  <input onChange={(e) => updateExperience(i, { period: e.target.value })} value={exp.period} />
                </div>
                <div className="field">
                  <label>职位</label>
                  <input onChange={(e) => updateExperience(i, { role: e.target.value })} value={exp.role} />
                </div>
              </div>
              <div className="field">
                <label>单位</label>
                <input onChange={(e) => updateExperience(i, { org: e.target.value || null })} value={exp.org ?? ''} />
              </div>
              <div className="field">
                <label>要点（每行一条）</label>
                <textarea onChange={(e) => updateExperience(i, { highlights: e.target.value.split('\n').filter(Boolean) })} value={(exp.highlights ?? []).join('\n')} />
              </div>
            </div>
          </section>
        ))}
        <div>
          <button className="btn" onClick={addExperience} type="button">
            + 添加经历
          </button>
        </div>
      </div>

      <section className="card" style={{ marginTop: 20 }}>
        <div className="card__head">
          <span>教育背景</span>
        </div>
        <div className="card__body">
          <div className="field">
            <label htmlFor="edu">每行一条，格式：时间段 | 学位 | 学校</label>
            <textarea id="edu" onChange={(e) => set('educationText', e.target.value)} placeholder="2013 — 2017 | 计算机科学 学士 | 某大学" value={form.educationText} />
          </div>
        </div>
      </section>

      <div className="sticky-save">
        <Link className="btn" to="/resumes">
          取消
        </Link>
        <MenuAction code={isNew ? 'resumes-create' : 'resumes-update'}>
          <button className="btn btn--primary" disabled={busy} type="submit">
            保存
          </button>
        </MenuAction>
      </div>
    </form>
  )
}
