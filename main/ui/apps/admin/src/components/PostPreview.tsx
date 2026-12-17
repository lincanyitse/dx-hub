import { useEffect, useMemo } from 'react'

import { renderMarkdown } from '@dx-hub/shared'

import { fmtDateTime } from '@/lib/format'

interface Props {
  open: boolean
  onClose: () => void
  title: string
  categoryName: string | null
  tags: string[]
  /** 编辑器里的 datetime-local 原始值（本地时间，无时区）。 */
  publishedAt: string
  bodyMd: string
}

/** 与后端 estimate_reading_minutes 保持一致：去代码/标记/空白后按 400 字/分钟，最少 1 分钟。 */
function estimateReadingMinutes(md: string): number {
  const text = md.replace(/```[\s\S]*?```|`[^`]*`|<[^>]+>|[#>*_\-\[\]()!]/g, ' ').replace(/\s+/g, '')
  return Math.max(1, Math.round(text.length / 400))
}

function formatPublished(value: string): string {
  if (!value) return '未设置发布时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '未设置发布时间'
  return fmtDateTime(date.toISOString())
}

export function PostPreview({ open, onClose, title, categoryName, tags, publishedAt, bodyMd }: Props) {
  const { html, toc } = useMemo(() => renderMarkdown(bodyMd), [bodyMd])

  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open) return null

  const jump = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div aria-label="文章预览" aria-modal="true" className="preview-overlay" role="dialog">
      <div className="preview-overlay__bar">
        <span className="muted">预览 · 当前编辑内容（未保存的修改不会对外发布）</span>
        <button className="btn" onClick={onClose} type="button">
          关闭
        </button>
      </div>
      <div className="preview-overlay__body">
        <article>
          <header className="preview-article__head">
            {categoryName ? <p className="preview-article__eyebrow">{categoryName}</p> : null}
            <h1 className="preview-article__title">{title || '未命名文章'}</h1>
            <div className="preview-article__meta">
              <span>{formatPublished(publishedAt)}</span>
              <span>{estimateReadingMinutes(bodyMd)} 分钟阅读</span>
              {tags.length ? <span>{tags.join(' · ')}</span> : null}
            </div>
          </header>

          <div className={`md-preview__layout${toc.length ? '' : ' md-preview__layout--single'}`}>
            {html ? <div className="md-preview" dangerouslySetInnerHTML={{ __html: html }} /> : <p className="muted">正文待补充。</p>}

            {toc.length ? (
              <nav aria-label="目录" className="md-preview__toc">
                <span className="md-preview__toc-title">目录</span>
                <ol>
                  {toc.map((item) => (
                    <li key={item.id}>
                      <button onClick={() => jump(item.id)} type="button">
                        {item.text}
                      </button>
                    </li>
                  ))}
                </ol>
              </nav>
            ) : null}
          </div>
        </article>
      </div>
    </div>
  )
}
