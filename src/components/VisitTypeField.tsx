import type { VisitType } from '../types'

export function VisitTypeField({
  label,
  value,
  allowMeet = false,
  onChange,
}: {
  label: string
  value?: VisitType
  allowMeet?: boolean
  onChange: (value: VisitType | undefined) => void
}) {
  return (
    <label>
      {label}
      <select
        value={value ?? 'walk'}
        onChange={(event) => onChange(event.target.value === 'walk' ? undefined : (event.target.value as VisitType))}
      >
        <option value="walk">Walk</option>
        <option value="dropin">Drop-in at their home</option>
        {allowMeet ? <option value="meet">Meet and greet</option> : null}
      </select>
    </label>
  )
}
