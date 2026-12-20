import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import type { MediaDetail, MediaListQuery } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { MediaGrid, mediaMarkdown, MediaUploadButton } from '@/components/media'
import { Pagination } from '@/components/table'
import { useNavigation } from '@/layout/NavigationProvider'
import { formatApiError } from '@/lib/errors'
import { fmtBytes, fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

const KINDS = [
  { value: '', label: '全部类型' },
  { value: 'image', label: '图片' },
  { value: 'pdf', label: 'PDF' },
] as const

const REF_LABEL = { post: '文章', work: '作品', resume: '简历' } as const

function refPath(ref: MediaDetail['references'][number]): string {
  if (ref.target_type === 'post') return `/posts/${ref.id}`
  if (ref.target_type === 'work') return `/works/${ref.id}`
  return `/resumes/${ref.id}`
}

export function MediaLibraryPage() {
  const { client } = useAuth()
  const { hasAction } = useNavigation()
  const [params, setParams] = useSearchParams()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const kindParam = params.get('kind')
  const query: MediaListQuery = {
    page: Number(params.get('page') ?? '1'),
    size: Number(params.get('size') ?? '20'),
    q: params.get('q') ?? undefined,
    kind: kindParam === 'image' || kindParam === 'pdf' ? kindParam : undefined,
  }

  const { data, error, loading, reload } = useAsync(
    () => (client ? client.listMedia(query) : Promise.reject(new Error('未就绪'))),
    [client, query.page, query.size, query.q, query.kind],
  )

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k)
      else next.set(k, v)
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  async function upload(files: File[]) {
    if (!client || !hasAction('media-upload')) return
    setUploading(true)
    setActionError(null)
    try {
      for (const file of files) {
        await client.uploadMedia(file)
      }
      reload()
    } catch (err) {
      setActionError(formatApiError(err, '上传失败'))
    } finally {
      setUploading(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">媒体库</h1>
          <p className="page-sub">
            管理文章与作品使用的图片和 PDF 附件。当前默认存储：{data?.default_storage === 's3' ? 'S3 对象存储' : '本地磁盘'}
            {data?.default_storage === 's3' ? ` · ${data.access_policy === 'private' ? '私有实时签名' : '公开固定链接'}` : ''}
          </p>
        </div>
        <div className="page-actions">
          <MenuAction code="media-upload">
            <MediaUploadButton busy={uploading} onFiles={(files) => void upload(files)} />
          </MenuAction>
        </div>
      </div>

      {error ? <div className="login-error">{error}</div> : null}
      {actionError ? <div className="login-error">{actionError}</div> : null}

      <section className="card">
        <div className="filter-bar">
          <input aria-label="搜索文件名" defaultValue={query.q} onChange={(e) => update({ q: e.target.value })} placeholder="搜索文件名" type="search" />
          <select aria-label="媒体类型" onChange={(e) => update({ kind: e.target.value })} value={query.kind ?? ''}>
            {KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </div>

        <div
          className={dragging ? 'media-dropzone is-dragging' : 'media-dropzone'}
          onDragLeave={() => setDragging(false)}
          onDragOver={(e) => {
            e.preventDefault()
            if (hasAction('media-upload')) setDragging(true)
          }}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            const files = Array.from(e.dataTransfer.files)
            if (files.length) void upload(files)
          }}
          style={{ padding: 16 }}
        >
          {loading ? <div className="empty-row">加载中…</div> : null}
          {!loading && data && data.items.length === 0 ? <div className="empty-row">暂无媒体文件，可点击右上角上传或拖拽文件到此处。</div> : null}
          {data && data.items.length > 0 ? <MediaGrid items={data.items} onSelect={(a) => setSelectedId(a.id)} /> : null}
        </div>

        {data ? <Pagination data={data} onPage={(page) => update({ page: String(page) })} onSize={(size) => update({ size: String(size) })} /> : null}
      </section>

      {selectedId !== null ? (
        <MediaDetailDialog
          id={selectedId}
          onClose={() => setSelectedId(null)}
          onDeleted={() => {
            setSelectedId(null)
            reload()
          }}
        />
      ) : null}
    </>
  )
}

function MediaDetailDialog({ id, onClose, onDeleted }: { id: number; onClose: () => void; onDeleted: () => void }) {
  const { client } = useAuth()
  const { data: asset, error, loading } = useAsync(() => (client ? client.getMedia(id) : Promise.reject(new Error('未就绪'))), [client, id])
  const [copied, setCopied] = useState<'url' | 'md' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copy(text: string, which: 'url' | 'md') {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(which)
    } catch {
      setActionError('复制失败，请手动选中链接复制')
    }
  }

  async function remove() {
    if (!client) return
    setBusy(true)
    setActionError(null)
    try {
      await client.deleteMedia(id)
      onDeleted()
    } catch (err) {
      setActionError(formatApiError(err, '删除失败'))
      setConfirmDelete(false)
    } finally {
      setBusy(false)
    }
  }

  const refs = asset?.references ?? []

  return (
    <div aria-label="媒体详情" aria-modal="true" className="media-modal" role="dialog">
      <div className="card media-modal__panel" style={{ maxWidth: 640 }}>
        <div className="media-modal__head">
          <h2>媒体详情</h2>
          <MenuAction code="media-delete">
            <button className="btn btn--danger" disabled={!asset || busy} onClick={() => setConfirmDelete(true)} type="button">
              删除
            </button>
          </MenuAction>
        </div>

        {loading ? <div className="empty-row">加载中…</div> : null}
        {error ? <div className="login-error">{error}</div> : null}
        {actionError ? <div className="login-error">{actionError}</div> : null}

        {asset ? (
          <>
            <div className="media-preview">
              {asset.mime_type.startsWith('image/') ? (
                <img alt={asset.original_name} src={asset.url} />
              ) : (
                <div style={{ padding: 32, textAlign: 'center' }}>
                  <span className="media-card__file">PDF</span>
                  <p className="muted" style={{ marginBottom: 0 }}>
                    <a href={asset.url} rel="noreferrer" target="_blank">
                      在新窗口打开 PDF
                    </a>
                  </p>
                </div>
              )}
            </div>

            <dl className="media-detail-grid">
              <dt>文件名</dt>
              <dd>{asset.original_name}</dd>
              <dt>类型 / 大小</dt>
              <dd>
                {asset.mime_type} · {fmtBytes(asset.size_bytes)}
              </dd>
              <dt>存储 / 上传</dt>
              <dd>
                {asset.storage === 's3' ? 'S3 对象存储' : '本地磁盘'} · {fmtDateTime(asset.created_at)}
              </dd>
            </dl>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="media-url">文件链接</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input id="media-url" onFocus={(e) => e.target.select()} readOnly style={{ flex: 1, minWidth: 220 }} value={asset.url} />
                <button className="btn" onClick={() => void copy(asset.url, 'url')} type="button">
                  {copied === 'url' ? '已复制' : '复制链接'}
                </button>
                <button className="btn" onClick={() => void copy(mediaMarkdown(asset), 'md')} type="button">
                  {copied === 'md' ? '已复制' : '复制 Markdown'}
                </button>
              </div>
            </div>

            {refs.length > 0 ? (
              <div className="media-refs">
                正被 {refs.length} 处内容引用，删除后对应图片或附件将失效：
                <ul>
                  {refs.map((r) => (
                    <li key={`${r.target_type}-${r.id}`}>
                      <Link onClick={onClose} to={refPath(r)}>
                        [{REF_LABEL[r.target_type]}] {r.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : null}

        <div className="media-modal__foot" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose} type="button">
            关闭
          </button>
        </div>
      </div>

      <ConfirmDialog
        busy={busy}
        message={refs.length > 0 ? `该文件正被 ${refs.length} 处内容引用，删除后引用处将显示裂图或失效链接，且无法恢复。` : '删除后文件将从存储中移除，无法恢复。'}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void remove()}
        open={confirmDelete}
        title={`删除「${asset?.original_name ?? ''}」？`}
      />
    </div>
  )
}
