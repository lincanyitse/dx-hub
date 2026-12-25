import { useState, type FormEvent } from 'react'

import type { SiteNavItemInput, SiteNavItemOut, SiteNavItemUpdate } from '@dx-hub/api'

import { templateUrl } from './templateUi'
import { useAuth } from '@/auth/useAuth'
import { formatApiError } from '@/lib/errors'
import { useAsync } from '@/lib/useAsync'

const PRESET_URLS = [
  { url: '/works/', label: '作品页 /works/' },
  { url: '/resume/', label: '简历页 /resume/' },
  { url: '/blog/', label: '博客页 /blog/' },
  { url: '/contact/', label: '联系页 /contact/' },
  { url: '/search/', label: '搜索页 /search/' },
  { url: '/rss.xml', label: 'RSS /rss.xml' },
]

interface Props {
  initial: SiteNavItemOut | null
  onClose: () => void
  onSaved: () => void
}

export function SiteNavDialog({ initial, onClose, onSaved }: Props) {
  const { client } = useAuth()
  const tplQuery = useAsync(() => (client ? client.listPageTemplates() : Promise.resolve([])), [client])
  const templates = tplQuery.data ?? []

  const [label, setLabel] = useState(initial?.label ?? '')
  const [mode, setMode] = useState<'template' | 'url'>(initial && initial.template_id == null ? 'url' : 'template')
  const [templateId, setTemplateId] = useState<number | ''>(initial?.template_id ?? '')
  const [url, setUrl] = useState(initial && initial.template_id == null ? initial.url : '')
  const [targetBlank, setTargetBlank] = useState(initial?.target_blank ?? false)
  const [enabled, setEnabled] = useState(initial?.enabled ?? true)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const selectedTemplate = templateId !== '' ? templates.find((t) => t.id === templateId) : undefined

  function switchMode(nextMode: 'template' | 'url') {
    setMode(nextMode)
    setFormError(null)
    if (nextMode === 'template' && templateId === '' && templates.length) {
      const activeHome = templates.find((t) => t.page_key === 'home' && t.is_active) ?? templates[0]
      setTemplateId(activeHome.id)
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client) return
    if (!label.trim()) {
      setFormError('请填写导航名称')
      return
    }
    if (mode === 'template' && templateId === '') {
      setFormError('请选择要关联的内容模板')
      return
    }
    if (mode === 'url') {
      const u = url.trim()
      const ok = (u.startsWith('/') && !u.startsWith('//')) || /^https?:\/\/[^\s/]+/i.test(u)
      if (!ok || u.includes('\\')) {
        setFormError('自定义链接需以单个 / 开头（如 /works/）或 http(s):// 开头，不能是 // 或 javascript: 地址')
        return
      }
    }
    setBusy(true)
    setFormError(null)
    try {
      if (initial) {
        const body: SiteNavItemUpdate =
          mode === 'template'
            ? { label: label.trim(), template_id: Number(templateId), url: null, target_blank: targetBlank, enabled }
            : { label: label.trim(), template_id: null, url: url.trim(), target_blank: targetBlank, enabled }
        await client.updateSiteNavItem(initial.id, body)
      } else {
        const body: SiteNavItemInput =
          mode === 'template'
            ? { label: label.trim(), template_id: Number(templateId), url: null, target_blank: targetBlank, enabled }
            : { label: label.trim(), template_id: null, url: url.trim(), target_blank: targetBlank, enabled }
        await client.createSiteNavItem(body)
      }
      onSaved()
    } catch (err) {
      setFormError(formatApiError(err, '保存导航失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div aria-label={initial ? '编辑导航项' : '新增导航项'} aria-modal="true" className="media-modal" role="dialog" onClick={onClose}>
      <div className="card media-modal__panel" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <form onSubmit={(e) => void save(e)}>
          <div className="media-modal__head">
            <h2>{initial ? '编辑导航项' : '新增导航项'}</h2>
          </div>

          {formError ? <div className="login-error">{formError}</div> : null}

          <div className="media-modal__body" style={{ display: 'grid', gap: 14 }}>
            <div className="field">
              <label htmlFor="nav-label">导航名称</label>
              <input id="nav-label" maxLength={40} onChange={(e) => setLabel(e.target.value)} placeholder="如：小说专题、作品、博客" value={label} />
            </div>

            <div style={{ display: 'flex', gap: 18 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input checked={mode === 'template'} name="nav-mode" onChange={() => switchMode('template')} type="radio" />
                关联内容模板
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input checked={mode === 'url'} name="nav-mode" onChange={() => switchMode('url')} type="radio" />
                自定义链接
              </label>
            </div>

            {mode === 'template' ? (
              <div className="field">
                <label htmlFor="nav-template">选择关联的内容模板</label>
                <select id="nav-template" onChange={(e) => setTemplateId(Number(e.target.value))} value={templateId}>
                  {templateId === '' ? <option value="">请选择模板…</option> : null}
                  <optgroup label="首页模板">
                    {templates
                      .filter((t) => t.page_key === 'home')
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}（{t.code}）{t.is_active ? '· 当前使用' : ''}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="博客页模板">
                    {templates
                      .filter((t) => t.page_key === 'blog')
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}（{t.code}）{t.is_active ? '· 当前使用' : ''}
                        </option>
                      ))}
                  </optgroup>
                </select>
                <p className="muted" style={{ marginTop: 6, marginBottom: 0, fontSize: 12 }}>
                  {selectedTemplate
                    ? `点击该导航将打开：${templateUrl(selectedTemplate)}（模板为当前使用则指向主入口，否则指向独立专题页；公开站重建后生效）`
                    : '选择模板后，访客点击此导航就会看到该模板配置的栏目与内容。'}
                </p>
              </div>
            ) : (
              <div className="field">
                <label htmlFor="nav-url">自定义链接地址</label>
                <input id="nav-url" onChange={(e) => setUrl(e.target.value)} placeholder="/works/ 或 https://example.com" value={url} />
                <select
                  aria-label="常用站内地址快捷填入"
                  onChange={(e) => {
                    if (!e.target.value) return
                    setUrl(e.target.value)
                    if (url.trim().startsWith('http')) setTargetBlank(false)
                  }}
                  style={{ marginTop: 6, width: '100%' }}
                  value=""
                >
                  <option value="">常用地址快捷填入…</option>
                  {PRESET_URLS.map((p) => (
                    <option key={p.url} value={p.url}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <p className="muted" style={{ marginTop: 6, marginBottom: 0, fontSize: 12 }}>
                  显示位置：全站顶部导航（桌面与移动端共用）；支持站内路径或 http(s) 外链。
                </p>
              </div>
            )}

            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input checked={targetBlank} onChange={(e) => setTargetBlank(e.target.checked)} type="checkbox" />
                新窗口打开
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input checked={enabled} onChange={(e) => setEnabled(e.target.checked)} type="checkbox" />
                在导航中显示
              </label>
            </div>
          </div>

          <div className="media-modal__foot" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button className="btn" onClick={onClose} type="button">
              取消
            </button>
            <button className="btn btn--primary" disabled={busy || tplQuery.loading} type="submit">
              {busy ? '保存中…' : '保存导航'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
