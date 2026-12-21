import { useState } from 'react'

import { ApiError, type MediaAsset, type MediaListQuery } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { MediaGrid, MediaUploadButton } from '@/components/media'
import { useAsync } from '@/lib/useAsync'

export function MediaPickerDialog({
  open,
  kind,
  title = '从媒体库选择',
  multiple = false,
  onClose,
  onSelect,
  onSelectMultiple,
}: {
  open: boolean
  kind?: 'image' | 'pdf'
  title?: string
  multiple?: boolean
  onClose: () => void
  onSelect: (asset: MediaAsset) => void
  onSelectMultiple?: (assets: MediaAsset[]) => void
}) {
  const { client } = useAuth()
  const [q, setQ] = useState('')
  const [typeFilter, setTypeFilter] = useState<'' | 'image' | 'pdf'>('')
  const [page, setPage] = useState(1)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Map<number, MediaAsset>>(new Map())

  const activeKind = kind ?? (typeFilter || undefined)
  const query: MediaListQuery = { page, size: 12, q: q.trim() || undefined, kind: activeKind }
  const { data, loading, reload } = useAsync(() => (open && client ? client.listMedia(query) : Promise.resolve(null)), [open, client, page, query.q, activeKind])

  if (!open) return null

  const pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1

  function toggle(asset: MediaAsset) {
    if (!multiple) {
      onSelect(asset)
      return
    }
    setSelected((prev) => {
      const next = new Map(prev)
      if (next.has(asset.id)) next.delete(asset.id)
      else next.set(asset.id, asset)
      return next
    })
  }

  async function upload(files: File[]) {
    if (!client) return
    setUploading(true)
    setError(null)
    try {
      const uploaded: MediaAsset[] = []
      for (const file of files) {
        uploaded.push(await client.uploadMedia(file))
      }
      reload()
      if (multiple) {
        setSelected((prev) => {
          const next = new Map(prev)
          for (const asset of uploaded) next.set(asset.id, asset)
          return next
        })
      } else if (uploaded.length === 1) {
        onSelect(uploaded[0])
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : '上传失败，请重试')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div aria-label={title} aria-modal="true" className="media-modal" role="dialog">
      <div className="card media-modal__panel">
        <div className="media-modal__head">
          <h2>{title}</h2>
          <MenuAction code="media-upload">
            <MediaUploadButton busy={uploading} label="上传并选用" onFiles={(files) => void upload(files)} />
          </MenuAction>
        </div>

        <div className="filter-bar">
          <input
            aria-label="搜索媒体文件名"
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
            placeholder="搜索文件名…"
            type="search"
            value={q}
          />
          {kind ? null : (
            <select
              aria-label="媒体类型"
              onChange={(e) => {
                setTypeFilter(e.target.value as '' | 'image' | 'pdf')
                setPage(1)
              }}
              value={typeFilter}
            >
              <option value="">全部类型</option>
              <option value="image">图片</option>
              <option value="pdf">PDF</option>
            </select>
          )}
        </div>

        {error ? <div className="login-error">{error}</div> : null}

        <div className="media-modal__body">
          {loading ? <div className="empty-row">加载中…</div> : null}
          {!loading && data && data.items.length === 0 ? <div className="empty-row">暂无媒体文件，点击右上角上传。</div> : null}
          {data && data.items.length > 0 ? <MediaGrid items={data.items} onSelect={toggle} selectedIds={multiple ? new Set(selected.keys()) : undefined} /> : null}
        </div>

        <div className="media-modal__foot">
          <div className="pager__pages">
            <button className="btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} type="button">
              上一页
            </button>
            <span className="pager__position">
              第 {page} / {pages} 页
            </span>
            <button className="btn" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} type="button">
              下一页
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {multiple ? (
              <button
                className="btn btn--primary"
                disabled={selected.size === 0}
                onClick={() => {
                  onSelectMultiple?.(Array.from(selected.values()))
                  setSelected(new Map())
                }}
                type="button"
              >
                添加所选（{selected.size}）
              </button>
            ) : null}
            <button className="btn" onClick={onClose} type="button">
              取消
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
