import { useState, type FormEvent } from 'react'

import type { StorageSettingsInput, StorageTestResult } from '@dx-hub/api'

import { Can, MenuAction } from '@/auth/guards'
import { can } from '@/auth/permissions'
import { useAuth } from '@/auth/useAuth'
import { formatApiError } from '@/lib/errors'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

export function StoragePage() {
  const { client, user } = useAuth()
  const canReadSite = can(user, 'site:read')
  const settings = useAsync(() => (client ? client.storageSettings() : Promise.resolve(null)), [client])
  const siteStatus = useAsync(() => (client && canReadSite ? client.siteBuildStatus() : Promise.resolve(null)), [client, canReadSite])

  const [draft, setDraft] = useState<StorageSettingsInput | null>(null)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<StorageTestResult | null>(null)

  const savedData = settings.data
  const form: StorageSettingsInput | null =
    draft ??
    (savedData
      ? {
          backend: savedData.backend,
          max_upload_mb: savedData.max_upload_mb,
          s3_endpoint: savedData.s3_endpoint,
          s3_bucket: savedData.s3_bucket,
          s3_region: savedData.s3_region,
          s3_access_key: savedData.s3_access_key,
          s3_secret_key: '',
          s3_prefix: savedData.s3_prefix,
          s3_public_url: savedData.s3_public_url,
          s3_force_path_style: savedData.s3_force_path_style,
          access_policy: savedData.access_policy,
          presign_ttl_seconds: savedData.presign_ttl_seconds,
          rewrite_links: false,
        }
      : null)

  if (settings.loading && !form) return <div className="empty-row">加载中…</div>
  if (settings.error) return <div className="login-error">{settings.error}</div>
  if (!form) return null

  const set = <K extends keyof StorageSettingsInput>(key: K, value: StorageSettingsInput[K]) => {
    setDraft({ ...form, [key]: value })
    setSaved(false)
    setTestResult(null)
  }

  const switchingToPrivate = savedData?.access_policy === 'public' && form.access_policy === 'private' && form.backend === 's3'

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client || !form) return
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      const next = await client.updateStorageSettings({ ...form, rewrite_links: switchingToPrivate && form.rewrite_links })
      settings.setData(next)
      setDraft(null)
      setSaved(true)
    } catch (err) {
      setError(formatApiError(err, '保存失败'))
    } finally {
      setBusy(false)
    }
  }

  async function testConnection() {
    if (!client || !form) return
    setTesting(true)
    setError(null)
    setTestResult(null)
    try {
      setTestResult(await client.testStorage(form))
    } catch (err) {
      setError(formatApiError(err, '测试失败'))
    } finally {
      setTesting(false)
    }
  }

  async function rebuildNow() {
    if (!client) return
    setBusy(true)
    setError(null)
    try {
      siteStatus.setData(await client.rebuildSite())
    } catch (err) {
      setError(formatApiError(err, '触发重建失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void save(e)}>
      <div className="page-head">
        <div>
          <h1 className="page-title">存储设置</h1>
          <p className="page-sub">管理媒体库上传目标与 S3 对象存储；保存后即时生效，无需重启容器。</p>
        </div>
        <div className="page-actions">
          {form.backend === 's3' ? (
            <MenuAction code="storage-test">
              <button className="btn" disabled={testing || busy} onClick={() => void testConnection()} type="button">
                {testing ? '测试中…' : '测试连接'}
              </button>
            </MenuAction>
          ) : null}
          <MenuAction code="storage-save">
            <button className="btn btn--primary" disabled={busy || testing} type="submit">
              {busy ? '保存中…' : '保存设置'}
            </button>
          </MenuAction>
        </div>
      </div>

      {error ? <div className="login-error">{error}</div> : null}
      {saved ? (
        <div className="card" style={{ padding: '10px 14px', marginBottom: 16, borderColor: 'var(--success)', color: 'var(--success)' }}>
          已保存{savedData ? `（上次更新：${fmtDateTime(savedData.updated_at)}）` : ''}。
          {siteStatus.data?.enabled ? (
            <Can code="site:rebuild">
              <>
                公开站页面中的媒体链接需重建后刷新。
                <button className="btn" disabled={busy || siteStatus.data.building} onClick={() => void rebuildNow()} style={{ marginLeft: 8 }} type="button">
                  {siteStatus.data.building ? '构建中…' : '立即重建公开站'}
                </button>
              </>
            </Can>
          ) : null}
        </div>
      ) : null}
      {testResult ? (
        <div className="login-error" role="status" style={testResult.ok ? { background: 'var(--success-soft)', color: 'var(--success)' } : undefined}>
          {testResult.message}
        </div>
      ) : null}

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card__head">
          <span>基础设置</span>
        </div>
        <div className="card__body">
          <div className="field-row">
            <div className="field">
              <label htmlFor="storage-backend">默认存储后端</label>
              <select id="storage-backend" onChange={(e) => set('backend', e.target.value as 'local' | 's3')} value={form.backend}>
                <option value="local">本地磁盘（Docker 卷 /data/uploads）</option>
                <option value="s3">S3 兼容对象存储</option>
              </select>
              <span className="hint">历史媒体仍按各自记录的后端访问，切换不影响旧文件。</span>
            </div>
            <div className="field">
              <label htmlFor="max-upload">上传大小上限（MB）</label>
              <input id="max-upload" max={1024} min={1} onChange={(e) => set('max_upload_mb', Number(e.target.value))} type="number" value={form.max_upload_mb} />
              <span className="hint">支持 PNG / JPEG / WebP / GIF / PDF。</span>
            </div>
          </div>
        </div>
      </section>

      <section className="card" style={{ marginBottom: 16, opacity: form.backend === 's3' ? 1 : 0.65 }}>
        <div className="card__head">
          <span>S3 对象存储</span>
        </div>
        <div className="card__body">
          <div className="field-row">
            <div className="field">
              <label htmlFor="s3-endpoint">Endpoint</label>
              <input
                id="s3-endpoint"
                onChange={(e) => set('s3_endpoint', e.target.value)}
                placeholder="https://s3.us-east-1.amazonaws.com 或 MinIO/R2 地址"
                value={form.s3_endpoint}
              />
              <span className="hint">AWS S3 可留空；MinIO / R2 / OSS 填自定义 Endpoint。</span>
            </div>
            <div className="field">
              <label htmlFor="s3-region">Region</label>
              <input id="s3-region" onChange={(e) => set('s3_region', e.target.value)} placeholder="auto / us-east-1" value={form.s3_region} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="s3-bucket">Bucket</label>
              <input id="s3-bucket" onChange={(e) => set('s3_bucket', e.target.value)} placeholder="my-dxhub-media" value={form.s3_bucket} />
            </div>
            <div className="field">
              <label htmlFor="s3-prefix">路径前缀</label>
              <input id="s3-prefix" onChange={(e) => set('s3_prefix', e.target.value)} placeholder="uploads" value={form.s3_prefix} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="s3-ak">AccessKey</label>
              <input autoComplete="off" id="s3-ak" onChange={(e) => set('s3_access_key', e.target.value)} value={form.s3_access_key} />
            </div>
            <div className="field">
              <label htmlFor="s3-sk">SecretKey</label>
              <input
                autoComplete="new-password"
                id="s3-sk"
                onChange={(e) => set('s3_secret_key', e.target.value)}
                placeholder={savedData?.s3_secret_key ? '已保存，留空则不修改' : '请输入 SecretKey'}
                type="password"
                value={form.s3_secret_key}
              />
              <span className="hint">密钥仅保存到数据库，接口只返回掩码且不进入备份文件。</span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="s3-public-url">公开访问基址 / CDN 域名（公开模式）</label>
            <input
              id="s3-public-url"
              onChange={(e) => set('s3_public_url', e.target.value)}
              placeholder="https://cdn.example.com（留空按 Endpoint/Bucket 推导）"
              value={form.s3_public_url}
            />
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
            <input checked={form.s3_force_path_style} onChange={(e) => set('s3_force_path_style', e.target.checked)} type="checkbox" />
            使用 Path-style 寻址（MinIO 等自建服务通常需要开启）
          </label>
        </div>
      </section>

      <section className="card">
        <div className="card__head">
          <span>访问策略</span>
        </div>
        <div className="card__body">
          <label className="perm-item" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 12 }}>
            <input checked={form.access_policy === 'public'} name="access-policy" onChange={() => set('access_policy', 'public')} style={{ marginTop: 3 }} type="radio" />
            <span>
              <strong>公开读（固定链接，推荐公开站配图）</strong>
              <span className="hint" style={{ display: 'block' }}>
                文章/作品图片使用固定公开 URL（CDN / 公开前缀），SEO、RSS 与浏览器缓存友好；需确保桶或前缀允许公开读取。
              </span>
            </span>
          </label>
          <label className="perm-item" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 12 }}>
            <input checked={form.access_policy === 'private'} name="access-policy" onChange={() => set('access_policy', 'private')} style={{ marginTop: 3 }} type="radio" />
            <span>
              <strong>私有（实时 302 签名跳转）</strong>
              <span className="hint" style={{ display: 'block' }}>
                桶保持完全私有；媒体链接为站内 /api/public/media/{'{id}'}，访问时实时签发短效预签名 URL 并跳转，永不过期、不依赖定时重建刷链接。
              </span>
            </span>
          </label>

          {form.access_policy === 'private' ? (
            <>
              <div className="field" style={{ maxWidth: 240 }}>
                <label htmlFor="presign-ttl">签名有效期（秒，60–3600）</label>
                <input id="presign-ttl" max={3600} min={60} onChange={(e) => set('presign_ttl_seconds', Number(e.target.value))} type="number" value={form.presign_ttl_seconds} />
                <span className="hint">私有模式签名直连 S3 Endpoint，不经过 CDN 域名。</span>
              </div>
              {switchingToPrivate ? (
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, marginTop: 8 }}>
                  <input checked={form.rewrite_links} onChange={(e) => set('rewrite_links', e.target.checked)} type="checkbox" />
                  同时将文章/作品正文与封面中的旧公开媒体链接替换为站内签名地址（防止桶转私有后旧文裂图）
                </label>
              ) : null}
            </>
          ) : null}
        </div>
      </section>
    </form>
  )
}
