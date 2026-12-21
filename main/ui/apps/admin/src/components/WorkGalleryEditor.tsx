import { useRef, useState } from 'react'

import { ApiError, type MediaAsset, type WorkGalleryItem } from '@dx-hub/api'

import { Can, MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { MediaPickerDialog } from '@/components/MediaPickerDialog'

const MAX_ITEMS = 20

export function WorkGalleryEditor({ value, onChange }: { value: WorkGalleryItem[]; onChange: (items: WorkGalleryItem[]) => void }) {
  const { client } = useAuth()
  const input = useRef<HTMLInputElement>(null)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function appendAssets(assets: MediaAsset[]) {
    const existing = new Set(value.map((item) => item.url))
    const additions: WorkGalleryItem[] = []
    for (const asset of assets) {
      if (!asset.mime_type.startsWith('image/') || existing.has(asset.url)) continue
      existing.add(asset.url)
      additions.push({ url: asset.url, alt: asset.original_name.replace(/\.[^.]+$/, '') })
    }
    const next = [...value, ...additions].slice(0, MAX_ITEMS)
    if (value.length + additions.length > MAX_ITEMS) setError(`最多添加 ${MAX_ITEMS} 张截图，已保留前 ${MAX_ITEMS} 张`)
    else setError(null)
    onChange(next)
  }

  async function upload(files: File[]) {
    if (!client || files.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const uploaded: MediaAsset[] = []
      for (const file of files) {
        uploaded.push(await client.uploadMedia(file))
      }
      appendAssets(uploaded)
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : '上传失败，请重试')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  function move(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= value.length) return
    const next = [...value]
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }

  function setAlt(index: number, alt: string) {
    onChange(value.map((item, i) => (i === index ? { ...item, alt } : item)))
  }

  return (
    <div className="field" style={{ borderTop: '1px solid var(--line)', marginTop: 16, paddingTop: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div>
          <label>
            作品截图（{value.length}/{MAX_ITEMS}）
          </label>
          <p className="hint" style={{ margin: '2px 0 0' }}>
            展示在公开站作品详情页，支持排序与灯箱浏览。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Can code="media:read">
            <button className="btn" disabled={busy || value.length >= MAX_ITEMS} onClick={() => setPicking(true)} type="button">
              媒体库多选
            </button>
          </Can>
          <MenuAction code="media-upload">
            <button className="btn" disabled={busy || value.length >= MAX_ITEMS} onClick={() => input.current?.click()} type="button">
              {busy ? '上传中…' : '上传截图'}
            </button>
          </MenuAction>
        </div>
      </div>
      <input accept="image/png,image/jpeg,image/webp,image/gif" hidden multiple onChange={(e) => void upload(Array.from(e.target.files ?? []))} ref={input} type="file" />
      {error ? <span className="hint field-error">{error}</span> : null}
      {value.length === 0 ? (
        <p className="muted" style={{ margin: '12px 0 0', fontSize: 13 }}>
          还没有截图，可上传界面截图或从媒体库选择。
        </p>
      ) : (
        <ol
          style={{
            listStyle: 'none',
            margin: '12px 0 0',
            padding: 0,
            display: 'grid',
            gap: 12,
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          }}
        >
          {value.map((item, index) => (
            <li key={`${item.url}-${index}`} style={{ border: '1px solid var(--line)', borderRadius: 'var(--radius)', overflow: 'hidden', background: 'var(--surface)' }}>
              <div style={{ position: 'relative', aspectRatio: '16 / 10', background: 'var(--surface-muted)' }}>
                <img alt={item.alt || `截图 ${index + 1}`} src={item.url} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top', display: 'block' }} />
                <span
                  style={{
                    position: 'absolute',
                    left: 6,
                    top: 6,
                    padding: '1px 6px',
                    borderRadius: 4,
                    background: 'rgb(15 23 42 / 0.72)',
                    color: '#fff',
                    fontSize: 11,
                  }}
                >
                  {index + 1}
                </span>
              </div>
              <div style={{ padding: 8, display: 'grid', gap: 6 }}>
                <input aria-label={`第 ${index + 1} 张图片说明`} maxLength={200} onChange={(e) => setAlt(index, e.target.value)} placeholder="图片说明（可选）" value={item.alt} />
                <div style={{ display: 'flex', gap: 4 }}>
                  <button aria-label={`第 ${index + 1} 张上移`} className="btn btn--sm" disabled={index === 0} onClick={() => move(index, -1)} type="button">
                    ↑ 上移
                  </button>
                  <button aria-label={`第 ${index + 1} 张下移`} className="btn btn--sm" disabled={index === value.length - 1} onClick={() => move(index, 1)} type="button">
                    ↓ 下移
                  </button>
                  <button
                    aria-label={`移除第 ${index + 1} 张`}
                    className="btn btn--sm btn--ghost"
                    onClick={() => onChange(value.filter((_, i) => i !== index))}
                    style={{ marginLeft: 'auto' }}
                    type="button"
                  >
                    移除
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <MediaPickerDialog
        kind="image"
        multiple
        onClose={() => setPicking(false)}
        onSelect={() => {}}
        onSelectMultiple={(assets) => {
          appendAssets(assets)
          setPicking(false)
        }}
        open={picking}
        title="选择作品截图（可多选）"
      />
    </div>
  )
}
