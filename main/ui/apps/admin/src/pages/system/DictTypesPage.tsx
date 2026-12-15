import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'

import type { DictTypeInput } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EnabledPill } from '@/components/table'
import { useAsync } from '@/lib/useAsync'

interface Draft {
  id?: number
  code: string
  name: string
  description: string
  status: 'enabled' | 'disabled'
}

const EMPTY: Draft = { code: '', name: '', description: '', status: 'enabled' }

export function DictTypesPage() {
  const { client } = useAuth()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ id: number; name: string } | null>(null)

  const { data, loading, reload } = useAsync(() => (client ? client.listDictTypes() : Promise.reject(new Error('未就绪'))), [client])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client || !draft) return
    setBusy(true)
    setError(null)
    const body: DictTypeInput = {
      code: draft.code,
      name: draft.name,
      description: draft.description || null,
      status: draft.status,
    }
    try {
      if (draft.id) await client.updateDictType(draft.id, body)
      else await client.createDictType(body)
      setDraft(null)
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!client || !confirm) return
    setBusy(true)
    setError(null)
    try {
      await client.deleteDictType(confirm.id)
      setConfirm(null)
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败')
      setConfirm(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">字典</h1>
          <p className="page-sub">受控选项集合。系统字典不可删除。</p>
        </div>
        <div className="page-actions">
          <MenuAction code="dicts-manage">
            <button className="btn btn--primary" onClick={() => setDraft({ ...EMPTY })} type="button">
              + 新建字典类型
            </button>
          </MenuAction>
        </div>
      </div>

      {error ? <div className="login-error">{error}</div> : null}

      <section className="card">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Code</th>
                <th>名称</th>
                <th>系统</th>
                <th>条目数</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data?.map((t) => (
                <tr key={t.id}>
                  <td>
                    <code>{t.code}</code>
                  </td>
                  <td className="cell-title">
                    <Link to={`/system/dicts/${t.id}`}>{t.name}</Link>
                  </td>
                  <td>{t.is_system ? <span className="pill pill--default">系统</span> : '—'}</td>
                  <td className="num">{t.item_count}</td>
                  <td>
                    <EnabledPill status={t.status} />
                  </td>
                  <td>
                    <div className="row-actions">
                      <Link to={`/system/dicts/${t.id}`}>条目</Link>
                      <MenuAction code="dicts-manage">
                        <button onClick={() => setDraft({ id: t.id, code: t.code, name: t.name, description: t.description ?? '', status: t.status })} type="button">
                          编辑
                        </button>
                        {t.is_system ? null : (
                          <button className="danger" onClick={() => setConfirm({ id: t.id, name: t.name })} type="button">
                            删除
                          </button>
                        )}
                      </MenuAction>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data && data.length === 0 ? (
            <div className="empty-row">
              <strong>还没有字典类型</strong>
              点击右上角「新建字典类型」创建。
            </div>
          ) : null}
          {loading ? <div className="empty-row">加载中…</div> : null}
        </div>
      </section>

      {draft ? (
        <div
          aria-label="编辑字典类型"
          aria-modal="true"
          role="dialog"
          style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'rgb(16 24 40 / 0.45)', zIndex: 900 }}
        >
          <form className="card" onSubmit={(e) => void save(e)} style={{ padding: 24, maxWidth: 460, width: 'calc(100% - 32px)' }}>
            <h2 style={{ fontSize: 16, marginTop: 0 }}>{draft.id ? '编辑字典类型' : '新建字典类型'}</h2>
            <div className="field">
              <label htmlFor="d-code">Code</label>
              <input disabled={Boolean(draft.id)} id="d-code" onChange={(e) => setDraft({ ...draft, code: e.target.value })} value={draft.code} />
            </div>
            <div className="field">
              <label htmlFor="d-name">名称</label>
              <input id="d-name" onChange={(e) => setDraft({ ...draft, name: e.target.value })} value={draft.name} />
            </div>
            <div className="field">
              <label htmlFor="d-desc">描述</label>
              <input id="d-desc" onChange={(e) => setDraft({ ...draft, description: e.target.value })} value={draft.description} />
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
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
        message="字典下的所有条目会一并删除。"
        onCancel={() => setConfirm(null)}
        onConfirm={() => void remove()}
        open={confirm !== null}
        title={`删除字典「${confirm?.name ?? ''}」？`}
      />
    </>
  )
}
