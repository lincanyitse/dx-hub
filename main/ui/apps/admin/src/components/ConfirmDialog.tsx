export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = '确认删除',
  danger = true,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  if (!open) return null
  return (
    <div
      aria-label={title}
      aria-modal="true"
      role="dialog"
      style={{
        position: 'fixed',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        background: 'rgb(16 24 40 / 0.45)',
        zIndex: 900,
      }}
    >
      <div className="card" style={{ padding: 24, maxWidth: 400, width: 'calc(100% - 32px)', boxShadow: 'var(--shadow-lg)' }}>
        <h2 style={{ fontSize: 16, marginTop: 0 }}>{title}</h2>
        <p className="muted">{message}</p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onCancel} type="button">
            取消
          </button>
          <button className={danger ? 'btn btn--danger' : 'btn btn--primary'} disabled={busy} onClick={onConfirm} type="button">
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
