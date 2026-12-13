import { useCallback, useEffect, useState } from 'react'

import type { SiteBuildStatus } from '@dx-hub/api'

import { useAuth } from '@/auth/useAuth'
import { fmtDateTime } from '@/lib/format'

const RESULT_LABEL: Record<string, string> = { success: '成功', failed: '失败' }

export function SiteBuildCard() {
  const { client } = useAuth()
  const [status, setStatus] = useState<SiteBuildStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!client) return
    try {
      setStatus(await client.siteBuildStatus())
    } catch {
      setError('无法获取构建状态')
    }
  }, [client])

  useEffect(() => {
    void load()
  }, [load])

  // 构建中轮询，完成后停止。
  useEffect(() => {
    if (!status?.building) return
    const timer = setInterval(() => void load(), 3000)
    return () => clearInterval(timer)
  }, [status?.building, load])

  async function rebuild() {
    if (!client) return
    setBusy(true)
    setError(null)
    try {
      setStatus(await client.rebuildSite())
    } catch {
      setError('触发重建失败')
    } finally {
      setBusy(false)
    }
  }

  if (!status) return null

  const summary = !status.enabled
    ? '未配置构建器，请在部署中启用 builder 服务。'
    : status.building
      ? '公开站正在重建…'
      : status.last_built_at
        ? `上次构建：${fmtDateTime(status.last_built_at)}（${RESULT_LABEL[status.last_result ?? ''] ?? '—'}）`
        : '尚未构建。'

  return (
    <section className="card" style={{ marginTop: 24 }}>
      <div className="card__head">
        <h2>公开站</h2>
        <button className="btn" disabled={!status.enabled || status.building || busy} onClick={() => void rebuild()} type="button">
          {status.building ? '构建中…' : '重建公开站'}
        </button>
      </div>
      <div className="card__body">
        <p className="muted" style={{ margin: 0 }}>
          {summary}
        </p>
        {status.next_scheduled_at && status.enabled ? (
          <p className="muted" style={{ margin: '6px 0 0', fontSize: 12 }}>
            下次定时构建：{fmtDateTime(status.next_scheduled_at)}
          </p>
        ) : null}
        {status.last_error ? <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--danger, #b42318)' }}>{status.last_error}</p> : null}
        {error ? <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--danger, #b42318)' }}>{error}</p> : null}
      </div>
    </section>
  )
}
