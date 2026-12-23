import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'

import type { SiteBuilderSettingsInput, SiteBuildRun, SiteBuildStatus } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { Pagination } from '@/components/table'
import { formatApiError } from '@/lib/errors'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

const RESULT_LABEL = { running: '构建中', success: '成功', failed: '失败', skipped: '已跳过' } as const
const RESULT_CLASS = { running: '', success: 'pill--published', failed: 'pill--closed', skipped: 'pill--draft' } as const
const TRIGGER_LABEL = { scheduled: '定时', manual: '手动' } as const

const INTERVAL_PRESETS = [
  { label: '10 分钟', minutes: 10 },
  { label: '30 分钟', minutes: 30 },
  { label: '1 小时', minutes: 60 },
  { label: '6 小时', minutes: 360 },
  { label: '每天', minutes: 1440 },
]

const WEEKDAYS = [
  { value: 0, label: '一' },
  { value: 1, label: '二' },
  { value: 2, label: '三' },
  { value: 3, label: '四' },
  { value: 4, label: '五' },
  { value: 5, label: '六' },
  { value: 6, label: '日' },
]

function toggleDay(days: number[], day: number): number[] {
  return days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b)
}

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
  const size = Number(params.get('size') ?? '20')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [draft, setDraft] = useState<SiteBuilderSettingsInput | null>(null)
  const [saved, setSaved] = useState(false)

  const status = useAsync<SiteBuildStatus | null>(() => (client ? client.siteBuildStatus() : Promise.resolve(null)), [client])
  const settings = useAsync(() => (client ? client.siteSettings() : Promise.resolve(null)), [client])
  const runs = useAsync(() => (client ? client.siteBuilds({ page, size }) : Promise.resolve(null)), [client, page, size])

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
      status.reload()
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
          <MenuAction code="site-rebuild">
            <button className="btn btn--primary" disabled={!st?.enabled || !settings.data?.site_enabled || st?.building || busy} onClick={() => void rebuild()} type="button">
              {st?.building ? '构建中…' : '重建公开站'}
            </button>
          </MenuAction>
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
          {settings.data ? (
            <div className="kpi__delta">
              {settings.data.site_enabled ? (settings.data.schedule_enabled ? `每 ${settings.data.interval_minutes} 分钟` : '定时已关闭') : '公开站未启用'}
            </div>
          ) : null}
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
          <MenuAction code="site-settings">
            <button className="btn btn--sm" disabled={busy || !draft} form="site-settings" type="submit">
              保存设置
            </button>
          </MenuAction>
        </div>
        <form id="site-settings" onSubmit={(e) => void save(e)}>
          <div className="card__body">
            {settings.loading ? <p className="muted">加载中…</p> : null}
            {settings.error ? <p className="hint field-error">{settings.error}</p> : null}
            {form ? (
              <div style={{ display: 'grid', gap: 20 }}>
                <label className="perm-item" htmlFor="site-enabled" style={{ alignItems: 'center' }}>
                  <input
                    checked={form.site_enabled ?? false}
                    disabled={busy}
                    id="site-enabled"
                    onChange={(e) => setDraft({ ...form, site_enabled: e.target.checked, schedule_enabled: e.target.checked ? form.schedule_enabled : false })}
                    type="checkbox"
                  />
                  <span>
                    启用公开站
                    <span className="hint" style={{ display: 'block' }}>
                      {form.site_enabled ? '已启用：构建器与定时任务生效' : '已关闭：公开路径显示占位页，调度与手动重建不执行'}
                    </span>
                  </span>
                </label>

                <label className="perm-item" htmlFor="schedule-enabled" style={{ alignItems: 'center' }}>
                  <input
                    checked={form.schedule_enabled}
                    disabled={busy || !form.site_enabled}
                    id="schedule-enabled"
                    onChange={(e) => setDraft({ ...form, schedule_enabled: e.target.checked })}
                    type="checkbox"
                  />
                  <span>
                    启用定时重建
                    <span className="hint" style={{ display: 'block' }}>
                      {form.schedule_enabled
                        ? '已启用周期性兜底重建；内容修改仍会在约 20 秒防抖后自动重建'
                        : '已关闭周期性重建；内容修改约 20 秒防抖后自动重建，定时内容到点自动解锁'}
                    </span>
                  </span>
                </label>

                <div className="field" style={{ margin: 0 }}>
                  <span>构建间隔</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <div className="seg" role="group" aria-label="间隔预设">
                      {INTERVAL_PRESETS.map((preset) => (
                        <button
                          aria-pressed={form.interval_minutes === preset.minutes}
                          className={form.interval_minutes === preset.minutes ? 'is-on' : ''}
                          disabled={busy || !form.schedule_enabled}
                          key={preset.minutes}
                          onClick={() => setDraft({ ...form, interval_minutes: preset.minutes })}
                          type="button"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <input
                      aria-label="自定义间隔（分钟）"
                      disabled={busy || !form.schedule_enabled}
                      id="interval-minutes"
                      max={1440}
                      min={1}
                      onChange={(e) => setDraft({ ...form, interval_minutes: Number(e.target.value) })}
                      style={{ width: 96 }}
                      type="number"
                      value={form.interval_minutes}
                    />
                    <span className="hint">分钟，可自定义 1–1440</span>
                  </div>
                </div>

                <div className="field" style={{ margin: 0 }}>
                  <span>允许构建的星期</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {WEEKDAYS.map((day) => {
                      const active = form.schedule_days.length === 0 || form.schedule_days.includes(day.value)
                      return (
                        <button
                          aria-pressed={active}
                          className={'btn btn--sm' + (form.schedule_days.includes(day.value) ? ' btn--primary' : '')}
                          disabled={busy || !form.schedule_enabled}
                          key={day.value}
                          onClick={() => setDraft({ ...form, schedule_days: toggleDay(form.schedule_days, day.value) })}
                          type="button"
                        >
                          {day.label}
                        </button>
                      )
                    })}
                  </div>
                  <span className="hint">{form.schedule_days.length === 0 ? '未选择 = 每天' : '仅在选中的星期构建'}</span>
                </div>

                <div className="field-row" style={{ margin: 0 }}>
                  <div className="field" style={{ margin: 0 }}>
                    <label htmlFor="schedule-start">每日时段</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        disabled={busy || !form.schedule_enabled}
                        id="schedule-start"
                        onChange={(e) => setDraft({ ...form, schedule_start: e.target.value })}
                        type="time"
                        value={form.schedule_start}
                      />
                      <span className="muted">至</span>
                      <input
                        aria-label="结束时间"
                        disabled={busy || !form.schedule_enabled}
                        onChange={(e) => setDraft({ ...form, schedule_end: e.target.value })}
                        type="time"
                        value={form.schedule_end}
                      />
                    </div>
                  </div>
                  <div className="field" style={{ margin: 0 }}>
                    <label htmlFor="schedule-timezone">时区</label>
                    <input
                      disabled={busy || !form.schedule_enabled}
                      id="schedule-timezone"
                      onChange={(e) => setDraft({ ...form, timezone: e.target.value })}
                      value={form.timezone}
                    />
                  </div>
                </div>

                <div className="field-row" style={{ margin: 0 }}>
                  <div className="field" style={{ margin: 0 }}>
                    <label htmlFor="max-retries">失败重试（次）</label>
                    <input
                      disabled={busy}
                      id="max-retries"
                      max={5}
                      min={0}
                      onChange={(e) => setDraft({ ...form, max_retries: Number(e.target.value) })}
                      type="number"
                      value={form.max_retries}
                    />
                    <span className="hint">失败后按 15/30/60 秒退避自动重试</span>
                  </div>
                  <div className="field" style={{ margin: 0 }}>
                    <label htmlFor="build-timeout">单次超时（分钟）</label>
                    <input
                      disabled={busy}
                      id="build-timeout"
                      max={60}
                      min={1}
                      onChange={(e) => setDraft({ ...form, build_timeout_minutes: Number(e.target.value) })}
                      type="number"
                      value={form.build_timeout_minutes}
                    />
                  </div>
                </div>

                <label className="perm-item" style={{ alignItems: 'center' }} htmlFor="skip-unchanged">
                  <input
                    checked={form.skip_unchanged}
                    disabled={busy}
                    id="skip-unchanged"
                    onChange={(e) => setDraft({ ...form, skip_unchanged: e.target.checked })}
                    type="checkbox"
                  />
                  <span>
                    内容无变化时跳过构建
                    <span className="hint" style={{ display: 'block' }}>
                      自上次成功构建以来内容没有修改时，记录一条「跳过」而不重新构建
                    </span>
                  </span>
                </label>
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
                <th>尝试</th>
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
                  <td className="num">{run.attempt}</td>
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
            onSize={(n) => {
              const next = new URLSearchParams(params)
              next.set('size', String(n))
              next.delete('page')
              setParams(next, { replace: true })
            }}
          />
        ) : null}
      </section>
    </>
  )
}
