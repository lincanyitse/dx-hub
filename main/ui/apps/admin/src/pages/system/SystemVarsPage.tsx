import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'

import type { EntityStatus, SystemVarValueType } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EnabledPill, Pagination } from '@/components/table'
import { formatApiError } from '@/lib/errors'
import { useAsync } from '@/lib/useAsync'
import { invalidateSystemVars } from '@/lib/useSystemVars'

const GROUPS: Record<string, string> = {
  site: '站点',
  nav: '导航',
  home: '首页',
  works: '作品',
  blog: '博客',
  resume: '简历',
  contact: '联系',
  footer: '页脚',
  admin: '后台',
}

const VALUE_TYPES: Record<SystemVarValueType, string> = {
  text: '单行文本',
  textarea: '多行文本',
  url: '链接',
  email: '邮箱',
  number: '数字',
  boolean: '布尔值',
}

interface Draft {
  id?: number
  is_system?: boolean
  code: string
  name: string
  value: string
  value_type: SystemVarValueType
  group_code: string
  description: string
  is_public: boolean
  status: EntityStatus
  sort_order: number
}

const EMPTY: Draft = {
  code: '',
  name: '',
  value: '',
  value_type: 'text',
  group_code: 'site',
  description: '',
  is_public: true,
  status: 'enabled',
  sort_order: 0,
}

export function SystemVarsPage() {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [confirm, setConfirm] = useState<{ id: number; code: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const query = {
    page: Number(params.get('page') ?? '1'),
    size: Number(params.get('size') ?? '20'),
    q: params.get('q') ?? undefined,
    group_code: params.get('group_code') ?? undefined,
    status: (params.get('status') ?? undefined) as EntityStatus | undefined,
  }

  const { data, loading, reload } = useAsync(
    () => (client ? client.listSystemVars(query) : Promise.reject(new Error('未就绪'))),
    [client, query.page, query.size, query.q, query.group_code, query.status],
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

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client || !draft) return
    setBusy(true)
    setError(null)
    const body = {
      code: draft.code,
      name: draft.name,
      value: draft.value,
      value_type: draft.value_type,
      group_code: draft.group_code,
      description: draft.description || null,
      is_public: draft.is_public,
      status: draft.status,
      sort_order: draft.sort_order,
    }
    try {
      if (draft.id) await client.updateSystemVar(draft.id, body)
      else await client.createSystemVar(body)
      setDraft(null)
      invalidateSystemVars()
      reload()
    } catch (err) {
      setError(formatApiError(err, '保存失败'))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!client || !confirm) return
    setBusy(true)
    setError(null)
    try {
      await client.deleteSystemVar(confirm.id)
      setConfirm(null)
      invalidateSystemVars()
      reload()
    } catch (err) {
      setError(formatApiError(err, '删除失败'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">系统变量</h1>
          <p className="page-sub">站点与界面文案的键值配置；后台与邮件实时生效，公开站需下次重建后更新。</p>
        </div>
        <div className="page-actions">
          <MenuAction code="sysvar-create">
            <button className="btn btn--primary" onClick={() => setDraft({ ...EMPTY })} type="button">
              + 新建变量
            </button>
          </MenuAction>
        </div>
      </div>

      {error ? <div className="login-error">{error}</div> : null}

      <section className="card">
        <div className="filter-bar">
          <input aria-label="搜索变量" defaultValue={query.q} onChange={(e) => update({ q: e.target.value })} placeholder="搜索 code 或名称" type="search" />
          <select aria-label="分组筛选" onChange={(e) => update({ group_code: e.target.value })} value={query.group_code ?? ''}>
            <option value="">全部分组</option>
            {Object.entries(GROUPS).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
          <select aria-label="状态筛选" onChange={(e) => update({ status: e.target.value })} value={query.status ?? ''}>
            <option value="">全部状态</option>
            <option value="enabled">启用</option>
            <option value="disabled">停用</option>
          </select>
        </div>

        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Code</th>
                <th>名称</th>
                <th>值</th>
                <th>分组</th>
                <th>公开</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((v) => (
                <tr key={v.id}>
                  <td>
                    <code>{v.code}</code>
                    {v.is_system ? (
                      <span className="pill pill--default" style={{ marginLeft: 6 }}>
                        系统
                      </span>
                    ) : null}
                  </td>
                  <td className="cell-title">{v.name}</td>
                  <td style={{ maxWidth: 280, whiteSpace: 'pre-line', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.value || '—'}</td>
                  <td>{GROUPS[v.group_code] ?? v.group_code}</td>
                  <td>{v.is_public ? '是' : '否'}</td>
                  <td>
                    <EnabledPill status={v.status} />
                  </td>
                  <td>
                    <div className="row-actions">
                      <MenuAction code="sysvar-update">
                        <button
                          onClick={() =>
                            setDraft({
                              id: v.id,
                              is_system: v.is_system,
                              code: v.code,
                              name: v.name,
                              value: v.value,
                              value_type: v.value_type,
                              group_code: v.group_code,
                              description: v.description ?? '',
                              is_public: v.is_public,
                              status: v.status,
                              sort_order: v.sort_order,
                            })
                          }
                          type="button"
                        >
                          编辑
                        </button>
                      </MenuAction>
                      {v.is_system ? null : (
                        <MenuAction code="sysvar-delete">
                          <button className="danger" onClick={() => setConfirm({ id: v.id, code: v.code })} type="button">
                            删除
                          </button>
                        </MenuAction>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data && data.items.length === 0 ? <div className="empty-row">没有匹配的系统变量。</div> : null}
          {loading ? <div className="empty-row">加载中…</div> : null}
        </div>

        {data ? (
          <Pagination data={data} onPage={(page) => update({ page: String(page) })} onSize={(size) => update({ size: String(size), page: '1' })} sizeOptions={[20, 50, 100]} />
        ) : null}
      </section>

      {draft ? (
        <div
          aria-label={draft.id ? '编辑系统变量' : '新建系统变量'}
          aria-modal="true"
          role="dialog"
          style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'rgb(16 24 40 / 0.45)', zIndex: 900 }}
        >
          <form className="card" onSubmit={(e) => void save(e)} style={{ padding: 24, maxWidth: 560, width: 'calc(100% - 32px)', maxHeight: '90vh', overflowY: 'auto' }}>
            <h2 style={{ fontSize: 16, marginTop: 0 }}>{draft.id ? `编辑 ${draft.code}` : '新建系统变量'}</h2>
            <div className="field">
              <label htmlFor="sv-code">Code</label>
              <input
                disabled={Boolean(draft.is_system)}
                id="sv-code"
                onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                placeholder="如 site.name"
                value={draft.code}
              />
            </div>
            <div className="field">
              <label htmlFor="sv-name">名称</label>
              <input id="sv-name" onChange={(e) => setDraft({ ...draft, name: e.target.value })} value={draft.name} />
            </div>
            <div className="field">
              <label htmlFor="sv-type">值类型</label>
              <select
                id="sv-type"
                onChange={(e) => {
                  const value_type = e.target.value as SystemVarValueType
                  const value = value_type === 'boolean' && draft.value !== 'true' && draft.value !== 'false' ? 'false' : draft.value
                  setDraft({ ...draft, value_type, value })
                }}
                value={draft.value_type}
              >
                {Object.entries(VALUE_TYPES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sv-value">值</label>
              {draft.value_type === 'boolean' ? (
                <select id="sv-value" onChange={(e) => setDraft({ ...draft, value: e.target.value })} value={draft.value === 'true' ? 'true' : 'false'}>
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : draft.value_type === 'textarea' ? (
                <textarea id="sv-value" onChange={(e) => setDraft({ ...draft, value: e.target.value })} rows={4} value={draft.value} />
              ) : (
                <input
                  id="sv-value"
                  onChange={(e) => setDraft({ ...draft, value: e.target.value })}
                  type={draft.value_type === 'email' ? 'email' : draft.value_type === 'url' ? 'text' : draft.value_type === 'number' ? 'number' : 'text'}
                  value={draft.value}
                />
              )}
            </div>
            <div className="field">
              <label htmlFor="sv-group">分组</label>
              <select id="sv-group" onChange={(e) => setDraft({ ...draft, group_code: e.target.value })} value={draft.group_code}>
                {Object.entries(GROUPS).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}（{code}）
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sv-desc">说明</label>
              <input id="sv-desc" onChange={(e) => setDraft({ ...draft, description: e.target.value })} value={draft.description} />
            </div>
            <div className="field">
              <label htmlFor="sv-order">排序</label>
              <input id="sv-order" min={0} onChange={(e) => setDraft({ ...draft, sort_order: Number(e.target.value) })} type="number" value={draft.sort_order} />
            </div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
              <input checked={draft.is_public} onChange={(e) => setDraft({ ...draft, is_public: e.target.checked })} type="checkbox" />
              对公开站暴露（取消后仅后台与邮件可用）
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
              <input checked={draft.status === 'enabled'} onChange={(e) => setDraft({ ...draft, status: e.target.checked ? 'enabled' : 'disabled' })} type="checkbox" />
              启用
            </label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="btn" onClick={() => setDraft(null)} type="button">
                取消
              </button>
              <button className="btn btn--primary" disabled={busy} type="submit">
                保存
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <ConfirmDialog
        busy={busy}
        message="删除后公开站与后台会回退到代码中的默认文案（如有）。"
        onCancel={() => setConfirm(null)}
        onConfirm={() => void remove()}
        open={confirm !== null}
        title={`删除变量「${confirm?.code ?? ''}」？`}
      />
    </>
  )
}
