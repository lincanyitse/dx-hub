import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'

import type { SiteBuildRun, SiteBuilderSettingsInput, SiteBuildStatus } from '@dx-hub/api'

import { useAuth } from '@/auth/useAuth'
import { Can } from '@/auth/guards'
import { Pagination } from '@/components/table'
import { formatApiError } from '@/lib/errors'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

const RESULT_LABEL = { running: '构建中', success: '成功', failed: '失败' } as const
const RESULT_CLASS = { running: '', success: 'pill--published', failed: 'pill--closed' } as const
const TRIGGER_LABEL = { scheduled: '定时', manual: '手动' } as const

function statusSummary(status: SiteBuildStatus): string {
  if (!status.enabled) return '未配置构建器，请在部署中启用 builder 服务。'
  if (status.building) return '公开站正在重建…'
  if (!status.last_built_at) return '尚未构建。'
  const result = status.last_result ? RESULT_LABEL[status.last_result] : null
  return `上次构建：${fmtDateTime(status.last_built_at)}${result ? `（${result}）` : ''}`
}

function RunPill({ run }: { run: SiteBuildRun }) {
  return <span className={'pill ' + RESULT_CLASS[run.result]}>{RESULT_LABEL[run.result]}</span>
}

export function SitePage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get('page') ?? '1')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [draft, setDraft] = useState<SiteBuilderSettingsInput | null>(null)
  const [saved, setSaved] = useState(false)

  const status = useAsync<SiteBuildStatus | null>(() => (client ? client.siteBuildStatus() : Promise.resolve(null)), [client])
  const settings = useAsync(() => (client ? client.siteSettings() : Promise.resolve(null)), [client])
  const runs = useAsync(() => (client ? client.siteBuilds({ page, size: 20 }) : Promise.resolve(null)), [client, page])

  const form = draft ?? settings.data

  async function rebuild() {
    if (!client) return
    setBusy(true)
    setActionError(null)
    try {
      status.setData(await client.rebuildSite())
      runs.reload()
    } catch (err) {
      setActionError(formatApiError(err, '触发重建失败'))
    } finally {
      setBusy(false)
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client || !form) return
    setBusy(true)
    setActionError(null)
    setSaved(false)
    try {
      settings.setData(await client.updateSiteSettings(form))
      setDraft(null)
      setSaved(true)
    } catch (err) {
      setActionError(formatApiError(err, '保存失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">公开站</h1>
          <p className="page-sub">修改内容后，公开站需要重建才会更新；也可启用定时重建。</p>
        </div>
        <div className="page-actions">
          <Can code="site:rebuild">
            <button className="btn btn--primary" disabled={!status.data?.enabled || status.data?.building || busy} onClick={() => void rebuild()} type="button">
              {status.data?.building ? '构建中…' : '重建公开站'}
            </button>
          </Can>
        </div>
      </div>

      {actionError ? <div className="login-error">{actionError}</div> : null}

      <div className="form-grid">
        <section className="card">
          <div className="card__head">
            <h2>构建状态</h2>
          </div>
          <div className="card__body">
            {status.loading ? <p className="muted">加载中…</p> : null}
            {status.data ? (
              <>
                <p style={{ margin: 0 }}>{statusSummary(status.data)}</p>
                {status.data.next_scheduled_at && status.data.enabled ? (
                  <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>
                    下次定时构建：{fmtDateTime(status.data.next_scheduled_at)}
                  </p>
                ) : null}
                {status.data.last_error ? <p className="hint field-error">{status.data.last_error}</p> : null}
              </>
            ) : null}
          </div>
        </section>

        <section className="card">
          <div className="card__head">
            <h2>定时构建</h2>
          </div>
          <form onSubmit={(e) => void save(e)}>
            <div className="card__body">
              {settings.loading ? <p className="muted">加载中…</p> : null}
              {form ? (
                <>
                  <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <input
                      checked={form.schedule_enabled}
                      disabled={busy}
                      onChange={(e) => setDraft({ ...form, schedule_enabled: e.target.checked })}
                      type="checkbox"
                    />
                    <span>启用定时重建</span>
                  </label>
                  <label className="field">
                    <span>间隔（分钟）</span>
                    <input
                      disabled={busy || !form.schedule_enabled}
                      max={1440}
                      min={1}
                      onChange={(e) => setDraft({ ...form, interval_minutes: Number(e.target.value) })}
                      type="number"
                      value={form.interval_minutes}
                    />
                    <span className="hint">1–1440 分钟；保存后立即生效。</span>
                  </label>
                  {saved ? <p className="muted" style={{ margin: '8px 0 0', fontSize: 13 }}>已保存</p> : null}
                </>
              ) : null}
              {settings.error ? <p className="hint field-error">{settings.error}</p> : null}
            </div>
            <div className="card__foot" style={{ display: 'flex', justifyContent: 'flex-end', padding: '0 20px 20px' }}>
              <Can code="site:rebuild">
                <button className="btn" disabled={busy || !draft} type="submit">
                  保存设置
                </button>
              </Can>
            </div>
          </form>
        </section>
      </div>

      <section className="card" style={{ marginTop: 24 }}>
        <div className="card__head">
          <h2>构建历史</h2>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>开始时间</th>
                <th>触发方式</th>
                <th>结果</th>
                <th>耗时</th>
                <th>触发者</th>
                <th>错误</th>
              </tr>
            </thead>
            <tbody>
              {runs.data?.items.map((run) => (
                <tr key={run.id}>
                  <td className="num">{fmtDateTime(run.started_at)}</td>
                  <td>{TRIGGER_LABEL[run.trigger]}</td>
                  <td>
                    <RunPill run={run} />
                  </td>
                  <td className="num">{run.duration_ms == null ? '—' : `${(run.duration_ms / 1000).toFixed(1)} 秒`}</td>
                  <td>{run.triggered_by ?? '—'}</td>
                  <td className="cell-title" title={run.error ?? undefined}>
                    {run.error ? run.error.split('\n')[0] : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!runs.loading && runs.data && runs.data.items.length === 0 ? (
            <div className="empty-row">
              <strong>还没有构建记录</strong>
              手动重建或等待定时任务触发后会出现在这里。
            </div>
          ) : null}
          {runs.loading ? <div className="empty-row">加载中…</div> : null}
          {runs.error ? <div className="empty-row">{runs.error}</div> : null}
        </div>
        {runs.data ? (
          <Pagination
            data={runs.data}
            onPage={(p) => {
              const next = new URLSearchParams(params)
              next.set('page', String(p))
              setParams(next, { replace: true })
            }}
          />
        ) : null}
      </section>
    </>
  )
}
