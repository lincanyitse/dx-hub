import { useState, type FormEvent } from 'react'

import { sectionConfig, type LayoutType, type PageColumnInput, type PageColumnOut, type PageColumnUpdate, type PageTemplateOut, type SectionConfig } from '@dx-hub/api'

import { availableLayouts, isNativeLayout, LAYOUT_TYPE_LABELS, pageKeyLabel } from './templateUi'
import { useAuth } from '@/auth/useAuth'
import { Modal } from '@/components/Modal'
import { formatApiError } from '@/lib/errors'

interface Props {
  template: PageTemplateOut
  existingColumns: PageColumnOut[]
  initial: PageColumnOut | null
  onClose: () => void
  onSaved: () => void
}

export function ColumnDialog({ template, existingColumns, initial, onClose, onSaved }: Props) {
  const { client } = useAuth()
  const pageKey = template.page_key as 'home' | 'blog'
  const choices = availableLayouts(pageKey, existingColumns, initial?.id)
  const initialLayout: LayoutType = (initial?.layout_type as LayoutType | undefined) ?? choices[0] ?? 'list'
  const initialCfg = sectionConfig(initial?.config)

  const [name, setName] = useState(initial?.name ?? '')
  const [layoutType, setLayoutType] = useState<LayoutType>(initialLayout)
  const [description, setDescription] = useState(initial?.description ?? '')
  const [enabled, setEnabled] = useState(initial?.enabled ?? true)
  const [showTitle, setShowTitle] = useState(initialCfg.show_title)
  const [showSummary, setShowSummary] = useState(initialCfg.show_summary)
  const [limitText, setLimitText] = useState(initialCfg.limit != null ? String(initialCfg.limit) : '')
  const [moreUrl, setMoreUrl] = useState(initialCfg.more_url ?? '')
  const [moreText, setMoreText] = useState(initialCfg.more_text ?? '')
  const [sortOrder, setSortOrder] = useState(initial ? String(initial.sort_order) : '')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const native = isNativeLayout(layoutType)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client) return
    if (!name.trim()) {
      setFormError('请填写栏目名称')
      return
    }
    let orderValue: number | null = null
    if (sortOrder.trim()) {
      const parsed = Number(sortOrder)
      if (!Number.isInteger(parsed) || parsed < 0) {
        setFormError('序号须为大于等于 0 的整数')
        return
      }
      orderValue = parsed
    }
    const cfg: SectionConfig = native
      ? sectionConfig()
      : {
          show_title: showTitle,
          show_summary: showSummary,
          limit: limitText.trim() ? Number(limitText) : null,
          more_url: moreUrl.trim() || null,
          more_text: moreText.trim() || null,
        }
    setBusy(true)
    setFormError(null)
    try {
      if (initial) {
        const body: PageColumnUpdate = {
          name: name.trim(),
          layout_type: layoutType,
          description: description.trim() || null,
          enabled,
          config: cfg,
          ...(orderValue !== null ? { sort_order: orderValue } : {}),
        }
        await client.updatePageColumn(initial.id, body)
      } else {
        const body: PageColumnInput = {
          template_id: template.id,
          name: name.trim(),
          layout_type: layoutType,
          description: description.trim() || null,
          enabled,
          config: cfg,
        }
        const created = await client.createPageColumn(body)
        if (orderValue !== null) {
          await client.updatePageColumn(created.id, { sort_order: orderValue })
        }
      }
      onSaved()
    } catch (err) {
      setFormError(formatApiError(err, '保存子栏目失败'))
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
            {busy ? '保存中…' : '保存子栏目'}
          </button>
        </>
      }
      label={initial ? '编辑子栏目' : '新建子栏目'}
      maxWidth={600}
      onClose={onClose}
      onSubmit={(e) => void save(e)}
      title={
        <>
          {initial ? '编辑子栏目' : '新建子栏目'} · {template.name}
        </>
      }
    >
      {formError ? <div className="login-error">{formError}</div> : null}
      <div className="field-row">
        <div className="field">
          <label htmlFor="col-name">栏目名称</label>
          <input id="col-name" onChange={(e) => setName(e.target.value)} placeholder="如：小说连载、精选作品" value={name} />
        </div>
        <div className="field">
          <label htmlFor="col-layout">展示版式</label>
          <select id="col-layout" onChange={(e) => setLayoutType(e.target.value as LayoutType)} value={layoutType}>
            {choices.map((lt) => (
              <option key={lt} value={lt}>
                {LAYOUT_TYPE_LABELS[lt]}
                {lt === 'list' || lt === 'grid' ? '' : `（仅${pageKeyLabel(lt === 'post_timeline' ? 'blog' : 'home')}）`}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="col-desc">栏目导语</label>
        <input id="col-desc" onChange={(e) => setDescription(e.target.value)} placeholder="选填，显示在公开站栏目标题下方" value={description} />
      </div>

      <div className="field">
        <label htmlFor="col-sort-order">序号（数字越小越靠前）</label>
        <input
          id="col-sort-order"
          min={0}
          onChange={(e) => setSortOrder(e.target.value)}
          placeholder={initial ? '默认保持原序号' : '留空则排在最后'}
          type="number"
          value={sortOrder}
        />
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input checked={enabled} onChange={(e) => setEnabled(e.target.checked)} type="checkbox" />
        在公开站显示该栏目
      </label>

      {native ? (
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>
          该版式内容由系统自动读取（系统变量或全部已发布文章），无需到「内容管理」添加关联。
        </p>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input checked={showTitle} onChange={(e) => setShowTitle(e.target.checked)} type="checkbox" />
              显示栏目标题
            </label>
            {layoutType === 'list' ? (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input checked={showSummary} onChange={(e) => setShowSummary(e.target.checked)} type="checkbox" />
                显示内容摘要
              </label>
            ) : null}
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              最多展示条数
              <input min={1} max={50} onChange={(e) => setLimitText(e.target.value)} placeholder="全部" style={{ width: 80 }} type="number" value={limitText} />
            </label>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="col-more-url">「更多」链接地址</label>
              <input id="col-more-url" onChange={(e) => setMoreUrl(e.target.value)} placeholder="选填，如 /blog/ 或 https://..." value={moreUrl} />
            </div>
            <div className="field">
              <label htmlFor="col-more-text">「更多」链接文字</label>
              <input id="col-more-text" onChange={(e) => setMoreText(e.target.value)} placeholder="默认：查看全部 →" value={moreText} />
            </div>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 12 }}>
            关联内容请到「内容管理」为该栏目添加（文章、作品、专栏均可，按关联顺序展示）。
          </p>
        </>
      )}
    </Modal>
  )
}
