import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'

import type { DictItemInput } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EnabledPill } from '@/components/table'
import { useAsync } from '@/lib/useAsync'

interface Draft {
  id?: number
  value: string
  label: string
  sort_order: string
  is_default: boolean
  status: 'enabled' | 'disabled'
}

const EMPTY: Draft = { value: '', label: '', sort_order: '0', is_default: false, status: 'enabled' }

export function DictItemsPage() {
  const { client } = useAuth()
  const { id } = useParams()
  const typeId = Number(id)

  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ id: number; label: string } | null>(null)

  const types = useAsync(() => (client ? client.listDictTypes() : Promise.reject(new Error('未就绪'))), [client])
  const type = types.data?.find((t) => t.id === typeId)

  const { data, loading, reload } = useAsync(() => (client ? client.listDictItems(typeId) : Promise.reject(new Error('未就绪'))), [client, typeId])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!client || !draft) return
    setBusy(true)
    setError(null)
    const body: DictItemInput = {
      value: draft.value,
      label: draft.label,
      sort_order: Number(draft.sort_order) || 0,
      is_default: draft.is_default,
      status: draft.status,
    }
    try {
      if (draft.id) await client.updateDictItem(typeId, draft.id, body)
      else await client.createDictItem(typeId, body)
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
    try {
      await client.deleteDictItem(typeId, confirm.id)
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
          <h1 className="page-title">{type?.name ?? '字典条目'}</h1>
          <p className="page-sub">
            <Link to="/system/dicts">← 返回字典列表</Link>
          </p>
        </div>
        <div className="page-actions">
          <MenuAction code="dicts-manage">
            <button className="btn btn--primary" onClick={() => setDraft({ ...EMPTY })} type="button">
              + 新建条目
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
                <th>值</th>
                <th>标签</th>
                <th>排序</th>
                <th>默认</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data?.map((i) => (
                <tr key={i.id}>
                  <td>
                    <code>{i.value}</code>
                  </td>
                  <td className="cell-title">{i.label}</td>
                  <td className="num">{i.sort_order}</td>
                  <td>{i.is_default ? <span className="pill pill--default">默认</span> : '—'}</td>
                  <td>
                    <EnabledPill status={i.status} />
                  </td>
                  <td>
                    <div className="row-actions">
                      <MenuAction code="dicts-manage">
                        <button
                          onClick={() =>
                            setDraft({
                              id: i.id,
                              value: i.value,
                              label: i.label,
                              sort_order: String(i.sort_order),
                              is_default: i.is_default,
                              status: i.status,
                            })
                          }
                          type="button"
                        >
                          编辑
                        </button>
                        <button className="danger" onClick={() => setConfirm({ id: i.id, label: i.label })} type="button">
                          删除
                        </button>
                      </MenuAction>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data && data.length === 0 ? (
            <div className="empty-row">
              <strong>还没有条目</strong>
              点击右上角「新建条目」创建。
            </div>
          ) : null}
          {loading ? <div className="empty-row">加载中…</div> : null}
        </div>
      </section>

      {draft ? (
        <div
          aria-label="编辑字典条目"
          aria-modal="true"
          role="dialog"
          style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'rgb(16 24 40 / 0.45)', zIndex: 900 }}
        >
          <form className="card" onSubmit={(e) => void save(e)} style={{ padding: 24, maxWidth: 460, width: 'calc(100% - 32px)' }}>
            <h2 style={{ fontSize: 16, marginTop: 0 }}>{draft.id ? '编辑条目' : '新建条目'}</h2>
            <div className="field">
              <label htmlFor="i-value">值</label>
              <input id="i-value" onChange={(e) => setDraft({ ...draft, value: e.target.value })} value={draft.value} />
            </div>
            <div className="field">
              <label htmlFor="i-label">标签</label>
              <input id="i-label" onChange={(e) => setDraft({ ...draft, label: e.target.value })} value={draft.label} />
            </div>
            <div className="field">
              <label htmlFor="i-sort">排序</label>
              <input id="i-sort" onChange={(e) => setDraft({ ...draft, sort_order: e.target.value })} value={draft.sort_order} />
            </div>
            <div className="field">
              <label htmlFor="i-default">默认项</label>
              <input checked={draft.is_default} id="i-default" onChange={(e) => setDraft({ ...draft, is_default: e.target.checked })} type="checkbox" />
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
        message="删除后无法恢复。"
        onCancel={() => setConfirm(null)}
        onConfirm={() => void remove()}
        open={confirm !== null}
        title={`删除条目「${confirm?.label ?? ''}」？`}
      />
    </>
  )
}
