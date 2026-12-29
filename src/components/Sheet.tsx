import type { ReactNode } from 'react'
import { Icon } from './Icon'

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
        <button type="button" className="text-btn back-btn" onClick={onClose}>
          <Icon name="back" size={22} />
          Back
        </button>
        <h1>{title}</h1>
        <div className="sheet-action">{action}</div>
      </header>
      <div className="sheet-body">{children}</div>
    </div>
  )
}
