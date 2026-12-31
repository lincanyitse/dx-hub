import { useState, type FormEvent } from 'react'

import type { PageTemplateInput, PageTemplateOut, PageTemplateUpdate } from '@dx-hub/api'

import { pageKeyLabel } from './templateUi'
import { useAuth } from '@/auth/useAuth'
import { Modal } from '@/components/Modal'
import { formatApiError } from '@/lib/errors'

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

interface Props {
  initial: PageTemplateOut | null
  copySource?: PageTemplateOut | null
  templates: PageTemplateOut[]
  onClose: () => void
  onSaved: (saved: PageTemplateOut) => void
}

export function TemplateDialog({ initial, copySource, templates, onClose, onSaved }: Props) {
  const { client } = useAuth()
  const [name, setName] = useState(copySource ? `${copySource.name} 副本` : (initial?.name ?? ''))
  const [code, setCode] = useState(copySource ? `${copySource.code}-copy` : (initial?.code ?? ''))
  const [pageKey, setPageKey] = useState<'home' | 'blog'>((copySource?.page_key as 'home' | 'blog') ?? initial?.page_key ?? 'home')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [copyFromId, setCopyFromId] = useState<number | ''>(copySource?.id ?? '')
  const [sortOrder, setSortOrder] = useState(initial ? String(initial.sort_order + 1) : '')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const selectedPageKey = initial?.page_key ?? pageKey
  const groupSize = templates.filter((t) => t.page_key === selectedPageKey && t.id !== initial?.id).length + (initial ? 1 : 0)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client) return
    if (!name.trim()) {
      setFormError('请填写模板名称')
      return
    }
    if (!SLUG_RE.test(code.trim())) {
      setFormError('code 只能是小写字母、数字与连字符（2 个字符以上），如 novel-topic')
      return
    }
    let orderValue: number | null = null
    if (sortOrder.trim()) {
      const parsed = Number(sortOrder)
      if (!Number.isInteger(parsed) || parsed < 1) {
        setFormError('序号须为大于等于 1 的整数')
        return
      }
      orderValue = parsed - 1
    }
    setBusy(true)
    setFormError(null)
    try {
      let saved: PageTemplateOut
      if (initial) {
        const body: PageTemplateUpdate = {
          name: name.trim(),
          code: code.trim(),
          description: description.trim() || null,
          ...(orderValue !== null ? { sort_order: orderValue } : {}),
        }
        saved = await client.updatePageTemplate(initial.id, body)
      } else {
        const body: PageTemplateInput = {
          name: name.trim(),
          code: code.trim(),
          page_key: pageKey,
          description: description.trim() || null,
          copy_from_id: copyFromId === '' ? null : Number(copyFromId),
        }
        saved = await client.createPageTemplate(body)
        if (orderValue !== null) {
          saved = await client.updatePageTemplate(saved.id, { sort_order: orderValue })
        }
      }
      onSaved(saved)
    } catch (err) {
      setFormError(formatApiError(err, '保存模板失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      footer={
        <>
          <button className="btn" onClick={onClose} type="button">
            取消
          </button>
          <button className="btn btn--primary" disabled={busy} type="submit">
            {busy ? '保存中…' : '保存模板'}
          </button>
        </>
      }
      label={initial ? '编辑模板' : '新建模板'}
      maxWidth={560}
      onClose={onClose}
      onSubmit={(e) => void save(e)}
      title={initial ? '编辑模板' : copySource ? `复制模板「${copySource.name}」` : '新建模板'}
    >
      {formError ? <div className="login-error">{formError}</div> : null}
      <div className="field-row">
        <div className="field">
          <label htmlFor="tpl-name">模板名称</label>
          <input id="tpl-name" onChange={(e) => setName(e.target.value)} placeholder="如：小说专题模板" value={name} />
        </div>
        <div className="field">
          <label htmlFor="tpl-code">模板标识 code</label>
          <input id="tpl-code" onChange={(e) => setCode(e.target.value)} placeholder="如 novel-topic" value={code} />
        </div>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 12 }}>
        独立访问地址：<code>/pages/{code.trim() || '<code>'}/</code>（公开站下次重建后生成；设为当前使用后同时接管主入口）。
      </p>

      {initial ? (
        <div className="field-row">
          <div className="field">
            <label>主入口位置</label>
            <div className="muted">{pageKeyLabel(initial.page_key)}（创建后不可修改）</div>
          </div>
          <div className="field">
            <label htmlFor="tpl-sort-order">展示序号（同位置模板组内，1 起）</label>
            <input
              id="tpl-sort-order"
              max={groupSize || undefined}
              min={1}
              onChange={(e) => setSortOrder(e.target.value)}
              placeholder="默认排在最后"
              type="number"
              value={sortOrder}
            />
          </div>
        </div>
      ) : (
        <>
          <div className="field-row">
            <div className="field">
              <label htmlFor="tpl-page-key">主入口位置</label>
              <select id="tpl-page-key" onChange={(e) => setPageKey(e.target.value as 'home' | 'blog')} value={pageKey}>
                <option value="home">首页（可设为当前使用渲染在 /）</option>
                <option value="blog">博客页（可设为当前使用渲染在 /blog/）</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="tpl-copy-from">复制已有模板的栏目与内容关联</label>
              <select id="tpl-copy-from" onChange={(e) => setCopyFromId(e.target.value === '' ? '' : Number(e.target.value))} value={copyFromId}>
                <option value="">不复制（创建空白模板）</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}（{pageKeyLabel(t.page_key)} · {t.column_count} 个栏目）
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="tpl-sort-order-new">展示序号（同位置模板组内，1 起，选填）</label>
            <input id="tpl-sort-order-new" min={1} onChange={(e) => setSortOrder(e.target.value)} placeholder="留空则排在最后" type="number" value={sortOrder} />
          </div>
        </>
      )}

      <div className="field">
        <label htmlFor="tpl-desc">简介 / 备注</label>
        <textarea id="tpl-desc" onChange={(e) => setDescription(e.target.value)} placeholder="选填；作为专题落地页时也会用作页面 SEO 描述" rows={2} value={description} />
      </div>
    </Modal>
  )
}
