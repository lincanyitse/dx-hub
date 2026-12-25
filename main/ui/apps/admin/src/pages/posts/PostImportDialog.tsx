import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'

import type { PostImportRequest, PostImportResult, PostSeriesOut } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { formatApiError } from '@/lib/errors'
import { localInputToIso } from '@/lib/format'

interface Props {
  onClose: () => void
  onImported: () => void
  defaultSeriesId?: number | null
  defaultStartOrder?: number
}

interface PickedFile {
  path: string
  filename: string
  body_md: string
}

const INTERVAL_PRESETS = [
  { label: '每天一章', minutes: 1440 },
  { label: '每 2 天', minutes: 2880 },
  { label: '每周一章', minutes: 10080 },
  { label: '同时发布', minutes: 0 },
]

function defaultStart(): string {
  const d = new Date()
  d.setSeconds(0, 0)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 只保留 .md，按路径里的章节号排序，便于按顺序排期。 */
function chapterOrder(file: PickedFile): number {
  const match = /第\s*(\d+)\s*章/.exec(file.filename)
  return match ? Number(match[1]) : 1_000_000
}

export function PostImportDialog({ onClose, onImported, defaultSeriesId, defaultStartOrder }: Props) {
  const { client } = useAuth()
  const [files, setFiles] = useState<PickedFile[]>([])
  const [categoryName, setCategoryName] = useState('小说')
  const [categorySlug, setCategorySlug] = useState('novel')
  const [status, setStatus] = useState<'published' | 'draft'>('published')
  const [start, setStart] = useState(defaultStart())
  const [intervalMinutes, setIntervalMinutes] = useState(1440)
  const [reschedule, setReschedule] = useState(false)
  const [series, setSeries] = useState<PostSeriesOut[]>([])
  const [seriesId, setSeriesId] = useState(defaultSeriesId ? String(defaultSeriesId) : '')
  const [startOrder, setStartOrder] = useState(String(defaultStartOrder ?? 1))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PostImportResult | null>(null)

  const sorted = useMemo(() => [...files].sort((a, b) => chapterOrder(a) - chapterOrder(b)), [files])

  useEffect(() => {
    if (!client) return
    void client
      .listSeries()
      .then(setSeries)
      .catch(() => setSeries([]))
  }, [client])

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []).filter((f) => f.name.toLowerCase().endsWith('.md'))
    const read = await Promise.all(
      picked.map(async (file) => ({
        path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
        filename: file.name,
        body_md: await file.text(),
      })),
    )
    setFiles(read)
    setResult(null)
    setError(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!client || !sorted.length) return
    setBusy(true)
    setError(null)
    try {
      const body: PostImportRequest = {
        items: sorted,
        category_name: categoryName,
        category_slug: categorySlug,
        schedule_start: localInputToIso(start) ?? new Date().toISOString(),
        interval_minutes: intervalMinutes,
        status,
        reschedule,
        series_id: seriesId ? Number(seriesId) : null,
        start_order: Math.max(1, Number(startOrder) || 1),
      }
      setResult(await client.importPosts(body))
      onImported()
    } catch (err) {
      setError(formatApiError(err, '导入失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      aria-label="批量导入章节"
      aria-modal="true"
      role="dialog"
      style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'rgb(16 24 40 / 0.45)', zIndex: 900 }}
      onClick={onClose}
    >
      <form
        className="card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void submit(e)}
        style={{ padding: 24, maxWidth: 640, width: 'calc(100% - 32px)', maxHeight: '90vh', overflow: 'auto' }}
      >
        <h2 style={{ fontSize: 16, marginTop: 0 }}>批量导入章节</h2>
        <p className="hint" style={{ marginTop: -4 }}>
          选择章节目录或多份 Markdown；按文件名里的「第NN章」排序排期，重导同一批会按 slug 更新内容。
        </p>

        <div className="field">
          <label htmlFor="import-files">章节目录 / 文件</label>
          <input id="import-files" multiple onChange={(e) => void pick(e)} type="file" accept=".md,text/markdown" {...({ webkitdirectory: '' } as Record<string, string>)} />
          {sorted.length ? (
            <span className="hint">
              已选择 {sorted.length} 个文件：
              {sorted
                .slice(0, 3)
                .map((f) => f.filename)
                .join('、')}
              {sorted.length > 3 ? ' …' : ''}
            </span>
          ) : (
            <span className="hint">选择 `~/Projects/末日文/正文` 目录即可一次导入全部章节。</span>
          )}
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="import-category-name">分类名称</label>
            <input id="import-category-name" onChange={(e) => setCategoryName(e.target.value)} value={categoryName} />
          </div>
          <div className="field">
            <label htmlFor="import-category-slug">分类 slug</label>
            <input id="import-category-slug" onChange={(e) => setCategorySlug(e.target.value)} value={categorySlug} />
          </div>
        </div>

        <div className="field">
          <label htmlFor="import-series">导入到专栏（可选）</label>
          <select id="import-series" onChange={(e) => setSeriesId(e.target.value)} value={seriesId}>
            <option value="">不加入专栏</option>
            {series.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}（{s.slug}）
              </option>
            ))}
          </select>
          <span className="hint">选择后按下方起始章节序号自动编号，公开站可按上一章/下一章连续阅读。</span>
        </div>

        {seriesId ? (
          <div className="field">
            <label htmlFor="import-start-order">起始章节序号</label>
            <input id="import-start-order" min={1} onChange={(e) => setStartOrder(e.target.value)} type="number" value={startOrder} />
            <span className="hint">本次文件按顺序编为起始序号起的连续序号（追加新批次时填「当前最大序号 + 1」避免撞号）；默认不重置已有章节的发布时间。</span>
          </div>
        ) : null}
        <div className="field-row">
          <div className="field">
            <label htmlFor="import-status">状态</label>
            <select id="import-status" onChange={(e) => setStatus(e.target.value as 'published' | 'draft')} value={status}>
              <option value="published">定时发布（到点后公开可见）</option>
              <option value="draft">草稿（不可见）</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="import-start">首章发布时间</label>
            <input disabled={status === 'draft'} id="import-start" onChange={(e) => setStart(e.target.value)} type="datetime-local" value={start} />
          </div>
        </div>

        <div className="field">
          <span>章节间隔</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <div className="seg" role="group" aria-label="章节间隔预设">
              {INTERVAL_PRESETS.map((preset) => (
                <button
                  aria-pressed={intervalMinutes === preset.minutes}
                  className={intervalMinutes === preset.minutes ? 'is-on' : ''}
                  disabled={status === 'draft'}
                  key={preset.minutes}
                  onClick={() => setIntervalMinutes(preset.minutes)}
                  type="button"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <input
              aria-label="自定义间隔（分钟）"
              disabled={status === 'draft'}
              max={525600}
              min={0}
              onChange={(e) => setIntervalMinutes(Number(e.target.value))}
              style={{ width: 100 }}
              type="number"
              value={intervalMinutes}
            />
            <span className="hint">分钟</span>
          </div>
        </div>

        <label className="perm-item" htmlFor="import-reschedule">
          <input checked={reschedule} id="import-reschedule" onChange={(e) => setReschedule(e.target.checked)} type="checkbox" />
          <span>
            重导时重新排期
            <span className="hint" style={{ display: 'block' }}>
              勾选后已有章节的发布时间会按本次设置重置；默认只更新正文
            </span>
          </span>
        </label>

        {error ? <p className="hint field-error">{error}</p> : null}
        {result ? (
          <div className="hint" style={{ marginTop: 8 }}>
            <strong>
              导入完成：新建 {result.created}、更新 {result.updated}
            </strong>
            <div style={{ maxHeight: 120, overflow: 'auto', marginTop: 4 }}>
              {result.items.map((p) => (
                <div key={p.id}>
                  {p.slug} · {p.title}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn" onClick={onClose} type="button">
            关闭
          </button>
          <MenuAction code="blog-import">
            <button className="btn btn--primary" disabled={busy || !sorted.length} type="submit">
              {busy ? '导入中…' : `导入 ${sorted.length || ''} 章`}
            </button>
          </MenuAction>
        </div>
      </form>
    </div>
  )
}
