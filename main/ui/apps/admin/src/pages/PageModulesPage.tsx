import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import type { AdminPageModule, PageKey, PageModuleConfig, PageModulesSaveRequest } from '@dx-hub/api'

import { Can, MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { formatApiError } from '@/lib/errors'
import { useAsync } from '@/lib/useAsync'

interface DraftModule {
  key: string
  module_type: string
  title: string
  enabled: boolean
  config: PageModuleConfig
}

const MODULE_META: Record<string, { label: string; defaultTitle: string; pages: PageKey[]; native?: boolean }> = {
  hero: { label: '首屏简介', defaultTitle: '首屏简介（文案来自系统变量）', pages: ['home'], native: true },
  nav_cards: { label: '入口卡片', defaultTitle: '四个导航入口卡片', pages: ['home'], native: true },
  series_list: { label: '专栏总览', defaultTitle: '专栏 / 连载列表', pages: ['home', 'blog'] },
  series_chapters: { label: '专栏章节展示', defaultTitle: '默认显示所关联专栏的名称', pages: ['home', 'blog'] },
  post_list: { label: '文章列表', defaultTitle: '最新文章', pages: ['home', 'blog'] },
  post_timeline: { label: '完整文章时间线（带筛选）', defaultTitle: '文章时间线', pages: ['blog'], native: true },
  work_list: { label: '作品展示', defaultTitle: '精选作品', pages: ['home', 'blog'] },
}

const MODULE_ORDER = ['hero', 'nav_cards', 'series_list', 'series_chapters', 'post_list', 'post_timeline', 'work_list']

function defaultConfigFor(type: string): PageModuleConfig {
  switch (type) {
    case 'series_list':
      return { source: 'all' }
    case 'series_chapters':
      return { mode: 'latest', limit: 6, show_intro: true }
    case 'post_list':
      return { source: 'latest', limit: 5 }
    case 'work_list':
      return { source: 'all', limit: 4 }
    default:
      return {}
  }
}

function fromServer(items: AdminPageModule[]): DraftModule[] {
  return items.map((m) => ({ key: `m-${m.id}`, module_type: m.module_type, title: m.title ?? '', enabled: m.enabled, config: { ...m.config } }))
}

function validateDrafts(items: DraftModule[]): string | null {
  for (const d of items) {
    const label = MODULE_META[d.module_type]?.label ?? d.module_type
    const c = d.config
    if (d.module_type === 'series_chapters' && !c.series_id) return `模块「${d.title || label}」未选择专栏`
    if (d.module_type === 'series_list' && c.source === 'selected' && !(c.series_ids && c.series_ids.length)) return '「专栏总览」选择指定专栏时至少勾选一个专栏'
    if (d.module_type === 'post_list') {
      if (c.source === 'category' && !c.category) return '「文章列表」按分类展示时必须选择分类'
      if (c.source === 'tag' && !c.tag) return '「文章列表」按标签展示时必须选择标签'
    }
    if (d.module_type === 'work_list') {
      if (c.source === 'tag' && !c.tag) return '「作品展示」按标签展示时必须选择标签'
      if (c.source === 'selected' && !(c.work_slugs && c.work_slugs.length)) return '「作品展示」手动挑选时至少选择一个作品'
    }
  }
  return null
}

export function PageModulesPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const page: PageKey = params.get('page') === 'blog' ? 'blog' : 'home'

  const { data, loading, error: loadError } = useAsync(() => (client ? client.listPageModules(page) : Promise.resolve({ items: [] })), [client, page])
  const series = useAsync(() => (client ? client.listSeries() : Promise.resolve([])), [client])
  const categories = useAsync(() => (client ? client.listCategories() : Promise.resolve([])), [client])
  const tags = useAsync(() => (client ? client.listTags() : Promise.resolve([])), [client])
  const works = useAsync(() => (client ? client.listWorks({ size: 100 }) : Promise.resolve({ items: [], total: 0, page: 1, size: 100 })), [client])

  const [drafts, setDrafts] = useState<DraftModule[]>([])
  const [loadedPage, setLoadedPage] = useState<PageKey | null>(null)
  const [dirty, setDirty] = useState(false)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [rebuilding, setRebuilding] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [addType, setAddType] = useState('series_chapters')
  const nextKeyRef = useRef(1)
  const handledAddRef = useRef('')

  useEffect(() => {
    if (data && loadedPage !== page) {
      const items = fromServer(data.items)
      setDrafts(items)
      setLoadedPage(page)
      setDirty(false)
      setSelectedKey(items[0]?.key ?? null)
      setMessage(null)
      setError(null)
    }
  }, [data, page, loadedPage])

  const addParam = params.get('add') ?? ''
  const seriesIdParam = Number(params.get('series_id'))
  useEffect(() => {
    if (loadedPage !== page || !addParam || !(addParam in MODULE_META)) return
    const dedupeKey = `${page}:${addParam}:${seriesIdParam}`
    if (handledAddRef.current === dedupeKey) return
    handledAddRef.current = dedupeKey

    const cfg = defaultConfigFor(addParam)
    if (addParam === 'series_chapters' && Number.isInteger(seriesIdParam) && seriesIdParam > 0) cfg.series_id = seriesIdParam
    const key = `new-${nextKeyRef.current++}`
    const item: DraftModule = { key, module_type: addParam, title: '', enabled: true, config: cfg }
    setDrafts((prev) => [...prev, item])
    setSelectedKey(key)
    setDirty(true)
    setMessage('已为你添加一个预配置的草稿模块（尚未保存），确认右侧配置后点击「保存本页模板」即可上线。')

    const next = new URLSearchParams(params)
    next.delete('add')
    next.delete('series_id')
    setParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedPage, page, addParam, seriesIdParam])

  const mutate = (updater: (prev: DraftModule[]) => DraftModule[]) => {
    setDrafts((prev) => updater(prev))
    setDirty(true)
    setMessage(null)
  }

  const patchSelected = (fn: (d: DraftModule) => DraftModule) => {
    mutate((prev) => prev.map((d) => (d.key === selectedKey ? fn(d) : d)))
  }
  const patchConfig = (patch: Partial<PageModuleConfig>) => {
    patchSelected((d) => ({ ...d, config: { ...d.config, ...patch } }))
  }

  const selected = drafts.find((d) => d.key === selectedKey) ?? null
  const availableTypes = MODULE_ORDER.filter((t) => {
    const meta = MODULE_META[t]
    if (!meta.pages.includes(page)) return false
    if (meta.native && drafts.some((d) => d.module_type === t)) return false
    return true
  })

  function move(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= drafts.length) return
    mutate((prev) => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  function addModule() {
    const type = availableTypes.includes(addType) ? addType : availableTypes[0]
    if (!type) return
    const key = `new-${nextKeyRef.current++}`
    const item: DraftModule = { key, module_type: type, title: '', enabled: true, config: defaultConfigFor(type) }
    mutate((prev) => [...prev, item])
    setSelectedKey(key)
  }

  async function save(rebuildNow = false) {
    if (!client) return
    const invalid = validateDrafts(drafts)
    if (invalid) {
      setError(invalid)
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const body: PageModulesSaveRequest = {
        page,
        items: drafts.map((d) => ({ module_type: d.module_type, title: d.title.trim() || null, enabled: d.enabled, config: d.config })),
      }
      const saved = await client.savePageModules(body)
      const items = fromServer(saved.items)
      setDrafts(items)
      setDirty(false)
      if (!selectedKey || !items.some((d) => d.key === selectedKey)) setSelectedKey(items[0]?.key ?? null)
      if (rebuildNow) {
        setRebuilding(true)
        try {
          const st = await client.rebuildSite()
          setMessage(st.enabled === false ? '模板已保存，但公开站当前处于未启用状态，未执行重建。' : '模板已保存，并已立即触发公开站重建（可在「系统 → 公开站」查看构建进度）。')
        } catch (err) {
          setMessage('模板已保存，但触发立即重建失败；可在「系统 → 公开站」手动重建。')
          setError(formatApiError(err, '立即重建失败'))
        } finally {
          setRebuilding(false)
        }
      } else {
        setMessage('模板已保存！公开站会在约 20 秒防抖后自动重建并生效，也可点击「保存并立即重建」马上刷新公开站。')
      }
    } catch (err) {
      setError(formatApiError(err, '保存模板失败'))
    } finally {
      setSaving(false)
      setRebuilding(false)
    }
  }

  const publicHref = page === 'home' ? '/' : '/blog/'
  const busy = saving || rebuilding

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">页面模板</h1>
          <p className="page-sub">控制公开站页面展示哪些模块、先后顺序，以及每个模块展示哪些内容（例如首页同时展示多部小说的连载章节）。</p>
        </div>
        <div className="page-actions">
          <a className="btn" href={publicHref} rel="noopener noreferrer" target="_blank">
            查看公开页 ↗
          </a>
          <MenuAction code="page-modules-save">
            <button className="btn" disabled={busy || !dirty} onClick={() => void save(true)} type="button">
              {rebuilding ? '重建中…' : '保存并立即重建'}
            </button>
          </MenuAction>
          <MenuAction code="page-modules-save">
            <button className="btn btn--primary" disabled={busy || !dirty} onClick={() => void save(false)} type="button">
              {saving ? '保存中…' : dirty ? '保存本页模板' : '已保存'}
            </button>
          </MenuAction>
        </div>
      </div>

      <div className="filter-bar" style={{ marginBottom: 16 }}>
        <div className="seg" role="group" aria-label="选择页面">
          <button aria-pressed={page === 'home'} className={page === 'home' ? 'is-on' : ''} onClick={() => setParams({ page: 'home' })} type="button">
            首页
          </button>
          <button aria-pressed={page === 'blog'} className={page === 'blog' ? 'is-on' : ''} onClick={() => setParams({ page: 'blog' })} type="button">
            博客页
          </button>
        </div>
        <span className="hint">
          保存后约 20 秒自动防抖重建公开站；只有启用的模块才会在公开站出现。
          <Can code="sysvar:read">
            {' '}
            <Link to="/system/vars">页面基础文案在系统变量中修改 →</Link>
          </Can>
        </span>
      </div>

      {error ? <div className="login-error">{error}</div> : null}
      {message ? (
        <div className="card" style={{ padding: '10px 14px', marginBottom: 12, fontSize: 13 }}>
          {message}
        </div>
      ) : null}
      {loadError ? <div className="login-error">{loadError}</div> : null}
      {loading ? <p className="hint">加载模板中…</p> : null}

      <div className="split-layout">
        <section className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <select
              aria-label="要添加的模块类型"
              onChange={(e) => setAddType(e.target.value)}
              style={{ flex: 1 }}
              value={availableTypes.includes(addType) ? addType : (availableTypes[0] ?? '')}
            >
              {availableTypes.map((t) => (
                <option key={t} value={t}>
                  {MODULE_META[t].label}
                </option>
              ))}
            </select>
            <MenuAction code="page-modules-save">
              <button className="btn btn--sm" disabled={!availableTypes.length} onClick={addModule} type="button">
                + 添加
              </button>
            </MenuAction>
          </div>

          {!drafts.length && !loading ? <div className="empty-row">当前页面还没有模块，使用上方下拉添加模块。</div> : null}

          <div style={{ display: 'grid', gap: 8 }}>
            {drafts.map((d, index) => {
              const meta = MODULE_META[d.module_type]
              const active = d.key === selectedKey
              return (
                <div
                  className="card"
                  key={d.key}
                  onClick={() => setSelectedKey(d.key)}
                  style={{
                    padding: '10px 12px',
                    cursor: 'pointer',
                    borderColor: active ? 'var(--accent)' : undefined,
                    opacity: d.enabled ? 1 : 0.6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 13 }}>
                      {index + 1}. {meta?.label ?? d.module_type}
                    </strong>
                    <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                      <button className="btn btn--sm" disabled={index === 0 || busy} onClick={() => move(index, -1)} title="上移" type="button">
                        ↑
                      </button>
                      <button className="btn btn--sm" disabled={index === drafts.length - 1 || busy} onClick={() => move(index, 1)} title="下移" type="button">
                        ↓
                      </button>
                      <MenuAction code="page-modules-save">
                        <button
                          className="btn btn--sm is-danger"
                          disabled={busy}
                          onClick={() => {
                            mutate((prev) => prev.filter((x) => x.key !== d.key))
                            if (selectedKey === d.key) setSelectedKey(null)
                          }}
                          type="button"
                        >
                          删除
                        </button>
                      </MenuAction>
                    </div>
                  </div>
                  <div className="hint" style={{ marginTop: 4 }}>
                    {d.title.trim() ? `标题：${d.title}` : `默认标题：${meta?.defaultTitle ?? '—'}`}
                  </div>
                  <label className="perm-item" htmlFor={`en-${d.key}`} onClick={(e) => e.stopPropagation()} style={{ marginTop: 6 }}>
                    <input
                      checked={d.enabled}
                      disabled={busy}
                      id={`en-${d.key}`}
                      onChange={(e) => mutate((prev) => prev.map((x) => (x.key === d.key ? { ...x, enabled: e.target.checked } : x)))}
                      type="checkbox"
                    />
                    <span>在公开站展示</span>
                  </label>
                </div>
              )
            })}
          </div>
        </section>

        <section className="card" style={{ padding: 20 }}>
          {!selected ? (
            <div className="empty-row">点击左侧任意模块配置它的标题与展示内容。</div>
          ) : (
            <div style={{ display: 'grid', gap: 14 }}>
              <div className="card__head" style={{ padding: 0, border: 0 }}>
                <span>配置模块：{MODULE_META[selected.module_type]?.label ?? selected.module_type}</span>
              </div>

              <div className="field">
                <label htmlFor="mod-title">自定义模块标题</label>
                <input
                  id="mod-title"
                  maxLength={80}
                  onChange={(e) => patchSelected((d) => ({ ...d, title: e.target.value }))}
                  placeholder={MODULE_META[selected.module_type]?.defaultTitle}
                  value={selected.title}
                />
                <span className="hint">留空使用模块默认标题。</span>
              </div>

              {selected.module_type === 'series_chapters' ? (
                <>
                  <div className="field">
                    <label htmlFor="mod-series">关联专栏（小说）</label>
                    <select id="mod-series" onChange={(e) => patchConfig({ series_id: e.target.value ? Number(e.target.value) : null })} value={selected.config.series_id ?? ''}>
                      <option value="">请选择专栏…</option>
                      {(series.data ?? []).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}（{s.post_count} 篇 · {s.status === 'completed' ? '已完结' : '连载中'}）
                        </option>
                      ))}
                    </select>
                    {selected.config.series_id && !(series.data ?? []).some((s) => s.id === selected.config.series_id) ? (
                      <span className="hint field-error">原关联专栏已不存在，请重新选择。</span>
                    ) : null}
                  </div>
                  <div className="field-row">
                    <div className="field">
                      <label htmlFor="mod-mode">章节展示方式</label>
                      <select id="mod-mode" onChange={(e) => patchConfig({ mode: e.target.value })} value={selected.config.mode ?? 'latest'}>
                        <option value="latest">最新 N 章（最新在前，适合追更）</option>
                        <option value="asc">正序前 N 章（第 1 章起，适合从头读）</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="mod-limit">显示章数</label>
                      <input
                        id="mod-limit"
                        max={30}
                        min={1}
                        onChange={(e) => patchConfig({ limit: Math.min(30, Math.max(1, Number(e.target.value) || 6)) })}
                        type="number"
                        value={selected.config.limit ?? 6}
                      />
                    </div>
                  </div>
                  <label className="perm-item" htmlFor="mod-intro">
                    <input checked={selected.config.show_intro !== false} id="mod-intro" onChange={(e) => patchConfig({ show_intro: e.target.checked })} type="checkbox" />
                    <span>在模块中显示专栏封面与简介</span>
                  </label>
                </>
              ) : null}

              {selected.module_type === 'series_list' ? (
                <>
                  <div className="field">
                    <label htmlFor="mod-slist-source">展示哪些专栏</label>
                    <select id="mod-slist-source" onChange={(e) => patchConfig({ source: e.target.value })} value={selected.config.source ?? 'all'}>
                      <option value="all">全部有公开章节的专栏</option>
                      <option value="selected">只展示我指定的专栏</option>
                    </select>
                  </div>
                  {selected.config.source === 'selected' ? (
                    <div className="field">
                      <span className="hint" style={{ display: 'block', marginBottom: 6 }}>
                        勾选要展示的专栏（顺序 = 勾选顺序）：
                      </span>
                      <div style={{ maxHeight: 240, overflowY: 'auto', display: 'grid', gap: 4 }}>
                        {(series.data ?? []).map((s) => {
                          const ids = selected.config.series_ids ?? []
                          return (
                            <label className="perm-item" htmlFor={`sl-${s.id}`} key={s.id}>
                              <input
                                checked={ids.includes(s.id)}
                                id={`sl-${s.id}`}
                                onChange={(e) => {
                                  const next = e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id)
                                  patchConfig({ series_ids: next })
                                }}
                                type="checkbox"
                              />
                              <span>
                                {s.title}（{s.post_count} 篇）
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ) : null}
                </>
              ) : null}

              {selected.module_type === 'post_list' ? (
                <>
                  <div className="field">
                    <label htmlFor="mod-plist-source">文章内容来源</label>
                    <select id="mod-plist-source" onChange={(e) => patchConfig({ source: e.target.value })} value={selected.config.source ?? 'latest'}>
                      <option value="latest">最新发布的文章</option>
                      <option value="category">指定分类下的文章</option>
                      <option value="tag">指定标签下的文章</option>
                    </select>
                  </div>
                  {selected.config.source === 'category' ? (
                    <div className="field">
                      <label htmlFor="mod-cat">选择分类</label>
                      <select id="mod-cat" onChange={(e) => patchConfig({ category: e.target.value || null })} value={selected.config.category ?? ''}>
                        <option value="">请选择分类…</option>
                        {(categories.data ?? []).map((c) => (
                          <option key={c.id} value={c.slug}>
                            {c.name}（{c.slug}）
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  {selected.config.source === 'tag' ? (
                    <div className="field">
                      <label htmlFor="mod-tag">选择标签</label>
                      <select id="mod-tag" onChange={(e) => patchConfig({ tag: e.target.value || null })} value={selected.config.tag ?? ''}>
                        <option value="">请选择标签…</option>
                        {(tags.data ?? []).map((t) => (
                          <option key={t.id} value={t.slug}>
                            {t.name}（{t.slug}）
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  <div className="field">
                    <label htmlFor="mod-plimit">显示条数</label>
                    <input
                      id="mod-plimit"
                      max={20}
                      min={1}
                      onChange={(e) => patchConfig({ limit: Math.min(20, Math.max(1, Number(e.target.value) || 5)) })}
                      type="number"
                      value={selected.config.limit ?? 5}
                    />
                  </div>
                </>
              ) : null}

              {selected.module_type === 'work_list' ? (
                <>
                  <div className="field">
                    <label htmlFor="mod-wlist-source">展示哪些作品</label>
                    <select id="mod-wlist-source" onChange={(e) => patchConfig({ source: e.target.value })} value={selected.config.source ?? 'all'}>
                      <option value="all">按后台排序的作品</option>
                      <option value="tag">指定标签的作品</option>
                      <option value="selected">手动挑选作品（按勾选顺序展示）</option>
                    </select>
                  </div>
                  {selected.config.source === 'tag' ? (
                    <div className="field">
                      <label htmlFor="mod-wtag">选择标签</label>
                      <select id="mod-wtag" onChange={(e) => patchConfig({ tag: e.target.value || null })} value={selected.config.tag ?? ''}>
                        <option value="">请选择标签…</option>
                        {(tags.data ?? []).map((t) => (
                          <option key={t.id} value={t.slug}>
                            {t.name}（{t.slug}）
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  {selected.config.source === 'selected' ? (
                    <div className="field">
                      <span className="hint" style={{ display: 'block', marginBottom: 6 }}>
                        勾选要展示的作品（顺序 = 勾选顺序）：
                      </span>
                      <div style={{ maxHeight: 240, overflowY: 'auto', display: 'grid', gap: 4 }}>
                        {(works.data?.items ?? []).map((w) => {
                          const slugs = selected.config.work_slugs ?? []
                          return (
                            <label className="perm-item" htmlFor={`w-${w.id}`} key={w.id}>
                              <input
                                checked={slugs.includes(w.slug)}
                                id={`w-${w.id}`}
                                onChange={(e) => {
                                  const next = e.target.checked ? [...slugs, w.slug] : slugs.filter((x) => x !== w.slug)
                                  patchConfig({ work_slugs: next })
                                }}
                                type="checkbox"
                              />
                              <span>{w.title}</span>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ) : null}
                  <div className="field">
                    <label htmlFor="mod-wlimit">显示数量</label>
                    <input
                      id="mod-wlimit"
                      max={12}
                      min={1}
                      onChange={(e) => patchConfig({ limit: Math.min(12, Math.max(1, Number(e.target.value) || 4)) })}
                      type="number"
                      value={selected.config.limit ?? 4}
                    />
                  </div>
                </>
              ) : null}

              {MODULE_META[selected.module_type]?.native ? (
                <p className="hint">
                  该模块是页面原生结构模块：
                  {selected.module_type === 'post_timeline'
                    ? '包含分类/标签筛选按钮与按年份分组的文章列表，内容自动取全部已发布文章。'
                    : '文案取自「系统 → 系统变量」中的首页配置，可控制是否展示或调整顺序，同一页面最多添加一个。'}
                </p>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </>
  )
}
