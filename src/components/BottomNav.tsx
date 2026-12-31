import type { TabId } from '../types'
import { Icon } from './Icon'

const TABS: { id: TabId; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'clients', label: 'Clients' },
  { id: 'money', label: 'Money' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'ads', label: 'Ads' },
]

export function BottomNav({
  tab,
  onChange,
}: {
  tab: TabId
  onChange: (tab: TabId) => void
}) {
  return (
    <nav className="bottom-nav" aria-label="Main">
      {TABS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={tab === item.id ? 'nav-item active' : 'nav-item'}
          aria-current={tab === item.id ? 'page' : undefined}
          onClick={() => onChange(item.id)}
        >
          <Icon name={item.id} />
          {item.label}
        </button>
      ))}
    </nav>
  )
}
