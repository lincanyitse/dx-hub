import { useEffect, useState, type FormEvent } from 'react'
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

function RunPill({ run }: { run: SiteBuildRun }) {
  return <span className={'pill ' + RESULT_CLASS[run.result]}>{RESULT_LABEL[run.result]}</span>
}

function Duration({ ms }: { ms: number | null | undefined }) {
  return <>{ms == null ? '—' : `${(ms / 1000).toFixed(1)} 秒`}</>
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

  // 构建中轮询状态与历史，完成后自动停止。
  useEffect(() => {
    if (!status.data?.building) return
    const timer = setInterval(() => {
      status.reload()
      runs.reload()
    }, 3000)
    return () => clearInterval(timer)
  }, [status.data?.building, status.reload, runs.reload])

  const form = draft ?? settings.data
  const latest = runs.data?.items[0]
  const st = status.data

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
            <button className="btn btn--primary" disabled={!st?.enabled || st?.building || busy} onClick={() => void rebuild()} type="button">
              {st?.building ? '构建中…' : '重建公开站'}
            </button>
          </Can>
        </div>
      </div>

      {actionError ? <div className="login-error">{actionError}</div> : null}

      <div className="kpis">
        <div className="kpi">
          <div className="kpi__label">最近构建</div>
          {status.loading || !st ? (
            <div className="kpi__value">—</div>
          ) : !st.enabled ? (
            <div className="kpi__value" style={{ fontSize: 16 }}>
              未配置构建器
            </div>
          ) : st.building ? (
            <div className="kpi__value" style={{ fontSize: 16 }}>
              正在构建…
            </div>
          ) : (
            <>
              <div className="kpi__value" style={{ fontSize: 16 }}>
                {fmtDateTime(st.last_built_at)}
              </div>
              {st.last_result ? (
                <div className="kpi__delta" style={st.last_result === 'failed' ? { color: 'var(--danger)' } : undefined}>
                  {RESULT_LABEL[st.last_result]}
                </div>
              ) : null}
            </>
          )}
        </div>
        <div className="kpi">
          <div className="kpi__label">上次耗时</div>
          <div className="kpi__value">
            <Duration ms={latest?.duration_ms} />
          </div>
          {latest ? <div className="kpi__delta">{TRIGGER_LABEL[latest.trigger]}触发</div> : null}
        </div>
        <div className="kpi">
          <div className="kpi__label">下次定时构建</div>
          <div className="kpi__value" style={{ fontSize: 16 }}>
            {st?.enabled && st.next_scheduled_at ? fmtDateTime(st.next_scheduled_at) : '—'}
          </div>
          {settings.data ? <div className="kpi__delta">{settings.data.schedule_enabled ? `每 ${settings.data.interval_minutes} 分钟` : '定时已关闭'}</div> : null}
        </div>
        <div className="kpi">
          <div className="kpi__label">构建历史</div>
          <div className="kpi__value">{runs.data ? runs.data.total : '—'}</div>
          <div className="kpi__delta" style={{ color: 'var(--text-secondary)' }}>
            最近记录
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card__head">
          <h2>定时构建</h2>
          <Can code="site:rebuild">
            <button className="btn btn--sm" disabled={busy || !draft} form="site-settings" type="submit">
              保存设置
            </button>
          </Can>
        </div>
        <form id="site-settings" onSubmit={(e) => void save(e)}>
          <div className="card__body">
            {settings.loading ? <p className="muted">加载中…</p> : null}
            {settings.error ? <p className="hint field-error">{settings.error}</p> : null}
            {form ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
                <label className="perm-item" style={{ alignItems: 'center', minHeight: 36 }} htmlFor="schedule-enabled">
                  <input
                    checked={form.schedule_enabled}
                    disabled={busy}
                    id="schedule-enabled"
                    onChange={(e) => setDraft({ ...form, schedule_enabled: e.target.checked })}
                    type="checkbox"
                  />
                  <span>
                    启用定时重建
                    <span className="hint" style={{ display: 'block' }}>
                      {form.schedule_enabled ? '已启用' : '已关闭'}
                    </span>
                  </span>
                </label>
                <div className="field" style={{ margin: 0, width: 180 }}>
                  <label htmlFor="interval-minutes">间隔（分钟）</label>
                  <input
                    disabled={busy || !form.schedule_enabled}
                    id="interval-minutes"
                    max={1440}
                    min={1}
                    onChange={(e) => setDraft({ ...form, interval_minutes: Number(e.target.value) })}
                    type="number"
                    value={form.interval_minutes}
                  />
                  <span className="hint">1–1440 分钟；保存后立即生效。</span>
                </div>
              </div>
            ) : null}
            {saved ? (
              <p className="muted" style={{ margin: '12px 0 0', fontSize: 13 }}>
                已保存
              </p>
            ) : null}
          </div>
        </form>
      </section>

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
                  <td className="num">
                    <Duration ms={run.duration_ms} />
                  </td>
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
