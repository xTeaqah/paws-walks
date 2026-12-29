import type { ReactNode } from 'react'

export function Sheet({
  title,
  onClose,
  children,
  action,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="sheet">
      <header className="sheet-header">
        <button type="button" className="text-btn" onClick={onClose}>
          Back
        </button>
        <h1>{title}</h1>
        <div className="sheet-action">{action}</div>
      </header>
      <div className="sheet-body">{children}</div>
    </div>
  )
}
