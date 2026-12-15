import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import type { SiteBuildStatus } from '@dx-hub/api'

import { Can, MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { formatApiError } from '@/lib/errors'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

const RESULT_LABEL: Partial<Record<NonNullable<SiteBuildStatus['last_result']>, string>> = { success: '成功', failed: '失败' }

function summarize(status: SiteBuildStatus): string {
  if (!status.enabled) return '未配置构建器，请在部署中启用 builder 服务。'
  if (status.building) return '公开站正在重建…'
  if (!status.last_built_at) return '尚未构建。'
  const result = status.last_result ? RESULT_LABEL[status.last_result] : null
  return `上次构建：${fmtDateTime(status.last_built_at)}${result ? `（${result}）` : ''}`
}

export function SiteBuildCard() {
  const { client } = useAuth()
  const { data: status, error, reload, setData } = useAsync(() => (client ? client.siteBuildStatus() : Promise.resolve(null)), [client])
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  // 构建中轮询，完成后停止。
  useEffect(() => {
    if (!status?.building) return
    const timer = setInterval(reload, 3000)
    return () => clearInterval(timer)
  }, [status?.building, reload])

  async function rebuild() {
    if (!client) return
    setBusy(true)
    setActionError(null)
    try {
      setData(await client.rebuildSite())
    } catch (err) {
      setActionError(formatApiError(err, '触发重建失败'))
    } finally {
      setBusy(false)
    }
  }

  if (!status) return null

  const problem = actionError ?? error

  return (
    <Can code="site:read">
      <section className="card" style={{ marginTop: 24 }}>
        <div className="card__head">
          <h2>公开站</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Link to="/system/site">管理 →</Link>
            <MenuAction code="site-rebuild">
              <button className="btn" disabled={!status.enabled || status.building || busy} onClick={() => void rebuild()} type="button">
                {status.building ? '构建中…' : '重建公开站'}
              </button>
            </MenuAction>
          </div>
        </div>
        <div className="card__body">
          <p className="muted" style={{ margin: 0 }}>
            {summarize(status)}
          </p>
          {status.next_scheduled_at && status.enabled ? (
            <p className="muted" style={{ margin: '6px 0 0', fontSize: 12 }}>
              下次定时构建：{fmtDateTime(status.next_scheduled_at)}
            </p>
          ) : null}
          {(problem ?? status.last_error) ? (
            <p className="hint field-error" style={{ margin: '8px 0 0' }}>
              {problem ?? status.last_error}
            </p>
          ) : null}
        </div>
      </section>
    </Can>
  )
}
