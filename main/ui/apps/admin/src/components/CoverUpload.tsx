import { useRef, useState } from 'react'

import { ApiError } from '@dx-hub/api'

import { useAuth } from '@/auth/useAuth'
import { MediaPickerDialog } from '@/components/MediaPickerDialog'

export function CoverUpload({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const { client } = useAuth()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pick(file: File | undefined) {
    if (!file || !client) return
    setBusy(true)
    setError(null)
    try {
      const asset = await client.uploadMedia(file)
      onChange(asset.url)
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : '上传失败，请重试')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="field">
      <label htmlFor="cover">封面</label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input id="cover" onChange={(e) => onChange(e.target.value)} placeholder="https:// 或上传图片" value={value} />
        <button className="btn" disabled={busy} onClick={() => input.current?.click()} type="button">
          {busy ? '上传中…' : '上传'}
        </button>
        <button className="btn" onClick={() => setPicking(true)} type="button">
          媒体库
        </button>
      </div>
      <input accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => void pick(e.target.files?.[0])} ref={input} type="file" />
      {error ? (
        <span className="hint" style={{ color: 'var(--danger, #b42318)' }}>
          {error}
        </span>
      ) : null}
      {value ? <img alt="封面预览" src={value} style={{ maxHeight: 96, marginTop: 8, objectFit: 'cover', width: '100%' }} /> : null}
      <MediaPickerDialog
        kind="image"
        onClose={() => setPicking(false)}
        onSelect={(asset) => {
          onChange(asset.url)
          setPicking(false)
        }}
        open={picking}
        title="选择封面图"
      />
    </div>
  )
}
