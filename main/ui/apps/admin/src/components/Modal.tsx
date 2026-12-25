import type { CSSProperties, FormEvent, ReactNode } from 'react'

export function Modal({
  label,
  title,
  maxWidth = 600,
  bodyGap = 12,
  onClose,
  onSubmit,
  children,
  footer,
  footerStyle,
}: {
  label: string
  title: ReactNode
  maxWidth?: number
  bodyGap?: number
  onClose: () => void
  onSubmit?: (e: FormEvent) => void
  children: ReactNode
  footer?: ReactNode
  footerStyle?: CSSProperties
}) {
  const content = (
    <>
      <div className="media-modal__head">
        <h2>{title}</h2>
      </div>
      <div className="media-modal__body" style={{ display: 'grid', gap: bodyGap }}>
        {children}
      </div>
      {footer ? (
        <div className="media-modal__foot" style={footerStyle ?? { display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          {footer}
        </div>
      ) : null}
    </>
  )
  return (
    <div aria-label={label} aria-modal="true" className="media-modal" role="dialog" onClick={onClose}>
      <div className="card media-modal__panel" style={{ maxWidth }} onClick={(e) => e.stopPropagation()}>
        {onSubmit ? <form onSubmit={onSubmit}>{content}</form> : content}
      </div>
    </div>
  )
}
