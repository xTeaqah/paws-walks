import type { VisitType } from '../types'

export function VisitTypeField({
  label,
  value,
  onChange,
}: {
  label: string
  value?: VisitType
  onChange: (value: VisitType | undefined) => void
}) {
  return (
    <label>
      {label}
      <select value={value ?? 'walk'} onChange={(event) => onChange(event.target.value === 'dropin' ? 'dropin' : undefined)}>
        <option value="walk">Walk</option>
        <option value="dropin">Drop-in at their home</option>
      </select>
    </label>
  )
}
