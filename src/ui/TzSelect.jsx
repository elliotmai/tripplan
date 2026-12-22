import { useId } from 'react'
import { TIMEZONE_GROUPS } from '../lib/timezones'
import { Field } from './Fields'

// A plain, native timezone menu: grouped, searchable by typing, works with a screen reader.
export default function TzSelect({ label = 'Timezone', value, onChange, hint }) {
  const id = useId()
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <select id={id} value={value || ''} onChange={e => onChange(e.target.value)}>
        {!value && <option value="">Choose a timezone</option>}
        {TIMEZONE_GROUPS.map(g => (
          <optgroup key={g.label} label={g.label}>
            {g.zones.map(z => <option key={z.id} value={z.id}>{z.label}</option>)}
          </optgroup>
        ))}
      </select>
    </Field>
  )
}
