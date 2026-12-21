import { useState, type ChangeEvent } from 'react'

import type { BackupCounts, BackupFile, BackupRestoreResult } from '@dx-hub/api'

import { MenuAction } from '@/auth/guards'
import { useAuth } from '@/auth/useAuth'
import { formatApiError } from '@/lib/errors'
import { fmtDateTime } from '@/lib/format'
import { useSystemVars } from '@/lib/useSystemVars'

const COUNT_LABEL: Record<keyof BackupCounts, string> = {
  categories: '分类',
  tags: '标签',
  works: '作品',
  post_series: '专栏',
  posts: '文章',
  resumes: '简历',
  inquiries: '询盘',
  roles: '角色',
  menus: '菜单',
  dict_types: '字典类型',
  dict_items: '字典条目',
  site_settings: '公开站设置',
  system_variables: '系统变量',
  media: '媒体',
}

function downloadJson(payload: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function stamp(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
}

function CountsTable({ result }: { result: BackupRestoreResult }) {
  const keys = Object.keys(COUNT_LABEL) as (keyof BackupCounts)[]
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th>类型</th>
            <th>新建</th>
            <th>更新</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => (
            <tr key={key}>
              <td>{COUNT_LABEL[key]}</td>
              <td className="num">{result.created[key]}</td>
              <td className="num">{result.updated[key]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** 粗略统计备份里各数组长度，用于导入前确认。 */
function summarize(data: Record<string, unknown>): string {
  const fields = ['works', 'post_series', 'posts', 'resumes', 'categories', 'tags', 'inquiries', 'roles', 'menus', 'dict_types', 'media']
  return fields
    .map((key) => {
      const value = data[key]
      return Array.isArray(value) ? `${COUNT_LABEL[key as keyof BackupCounts] ?? key} ${value.length}` : null
    })
    .filter(Boolean)
    .join(' · ')
}

export function BackupPage() {
  const { client } = useAuth()
  const { t } = useSystemVars()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exported, setExported] = useState<BackupFile | null>(null)

  const [parsed, setParsed] = useState<BackupFile | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [result, setResult] = useState<BackupRestoreResult | null>(null)

  async function doExport() {
    if (!client) return
    setExporting(true)
    setExportError(null)
    try {
      const payload = await client.exportBackup()
      downloadJson(payload, `dxhub-backup-${stamp()}.json`)
      setExported(payload)
    } catch (err) {
      setExportError(formatApiError(err, '导出失败'))
    } finally {
      setExporting(false)
    }
  }

  async function pickFile(e: ChangeEvent<HTMLInputElement>) {
    setRestoreError(null)
    setResult(null)
    setParsed(null)
    setFileName(null)
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)
    try {
      const json = JSON.parse(await file.text()) as BackupFile
      if (json?.format !== 'dxhub-backup' || !json.data) {
        setRestoreError(`这不是 ${t('admin.brand_name')} 备份文件（缺少 format/data）`)
        return
      }
      setParsed(json)
    } catch {
      setRestoreError('文件不是合法的 JSON')
    }
  }

  async function doRestore() {
    if (!client || !parsed) return
    setRestoring(true)
    setRestoreError(null)
    try {
      setResult(await client.restoreBackup(parsed))
    } catch (err) {
      setRestoreError(formatApiError(err, '导入失败'))
    } finally {
      setRestoring(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">备份</h1>
          <p className="page-sub">导出内容与配置备份，在另一个环境按 slug/code 合并导入；原始发布时间、创建时间与更新时间保持不变。</p>
        </div>
      </div>

      <div className="form-grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
        <section className="card">
          <div className="card__head">
            <h2>导出备份</h2>
            <MenuAction code="backup-export">
              <button className="btn btn--primary" disabled={exporting} onClick={() => void doExport()} type="button">
                {exporting ? '导出中…' : '导出备份'}
              </button>
            </MenuAction>
          </div>
          <div className="card__body">
            <p className="muted" style={{ margin: 0 }}>
              包含作品、文章、简历、分类标签、询盘及备注、字典、菜单/角色/权限、公开站设置与媒体文件；不包含管理员账号、操作日志与构建历史。
            </p>
            {exportError ? <p className="hint field-error">{exportError}</p> : null}
            {exported ? (
              <p className="muted" style={{ margin: '10px 0 0', fontSize: 13 }}>
                已生成备份（导出于 {fmtDateTime(exported.exported_at)}）：{summarize(exported.data)}
              </p>
            ) : null}
          </div>
        </section>

        <section className="card">
          <div className="card__head">
            <h2>导入恢复</h2>
          </div>
          <div className="card__body">
            <MenuAction code="backup-restore">
              <div className="field" style={{ margin: 0 }}>
                <label htmlFor="backup-file">备份文件（.json）</label>
                <input accept=".json,application/json" id="backup-file" onChange={(e) => void pickFile(e)} type="file" />
              </div>
              {parsed ? (
                <>
                  <p className="muted" style={{ margin: '10px 0', fontSize: 13 }}>
                    {fileName} · 导出于 {fmtDateTime(parsed.exported_at)} · {summarize(parsed.data)}
                  </p>
                  <p className="hint" style={{ marginBottom: 10 }}>
                    已存在的记录会按 slug/code 更新，不存在的会新建；备份里没有的现有数据会保留。
                  </p>
                </>
              ) : null}
              {restoreError ? <p className="hint field-error">{restoreError}</p> : null}
              <button className="btn btn--primary" disabled={restoring || !parsed} onClick={() => void doRestore()} type="button">
                {restoring ? '导入中…' : '确认导入'}
              </button>
            </MenuAction>
          </div>
        </section>
      </div>

      {result ? (
        <section className="card" style={{ marginTop: 24 }}>
          <div className="card__head">
            <h2>导入结果</h2>
          </div>
          <CountsTable result={result} />
          <div className="card__body" style={{ paddingTop: 12 }}>
            <p className="muted" style={{ margin: 0 }}>
              导入完成。已自动触发公开站重建，稍候即可看到更新后的内容；也可前往「系统 → 公开站」查看构建状态。
            </p>
          </div>
        </section>
      ) : null}
    </>
  )
}
