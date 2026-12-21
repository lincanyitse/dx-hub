import { useRef } from 'react'

import type { MediaAsset } from '@dx-hub/api'

import { fmtBytes, fmtDate } from '@/lib/format'

export const MEDIA_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,application/pdf'

export function mediaMarkdown(asset: Pick<MediaAsset, 'url' | 'original_name' | 'mime_type'>): string {
  const label = asset.original_name.replace(/[[\]]/g, '')
  return asset.mime_type.startsWith('image/') ? `![${label}](${asset.url})` : `[${label}](${asset.url})`
}

export function MediaThumb({ asset }: { asset: MediaAsset }) {
  if (asset.mime_type.startsWith('image/')) {
    return <img alt={asset.original_name} className="media-card__img" loading="lazy" src={asset.url} />
  }
  return <span className="media-card__file">PDF</span>
}

export function MediaGrid({ items, onSelect, selectedIds }: { items: MediaAsset[]; onSelect: (asset: MediaAsset) => void; selectedIds?: ReadonlySet<number> }) {
  return (
    <div className="media-grid">
      {items.map((asset) => {
        const selected = selectedIds?.has(asset.id) ?? false
        return (
          <button
            aria-pressed={selectedIds ? selected : undefined}
            className={selected ? 'media-card is-selected' : 'media-card'}
            key={asset.id}
            onClick={() => onSelect(asset)}
            type="button"
          >
            <div className="media-card__thumb">
              <MediaThumb asset={asset} />
              <span className="media-card__storage">{asset.storage === 's3' ? 'S3' : '本地'}</span>
              {selected ? <span className="media-card__check">✓</span> : null}
            </div>
            <div className="media-card__meta">
              <span className="media-card__name" title={asset.original_name}>
                {asset.original_name}
              </span>
              <span className="media-card__sub">
                {fmtBytes(asset.size_bytes)} · {fmtDate(asset.created_at)}
              </span>
            </div>
          </button>
        )
      })}
    </div>
  )
}

export function MediaUploadButton({ busy, label = '上传媒体', onFiles }: { busy?: boolean; label?: string; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button className="btn btn--primary" disabled={busy} onClick={() => input.current?.click()} type="button">
        {busy ? '上传中…' : label}
      </button>
      <input
        accept={MEDIA_ACCEPT}
        hidden
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          if (files.length) onFiles(files)
          e.target.value = ''
        }}
        ref={input}
        type="file"
      />
    </>
  )
}
