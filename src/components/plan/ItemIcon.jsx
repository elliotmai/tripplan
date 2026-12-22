import { Bed, MapPin } from '@phosphor-icons/react'
import { EVENT_TYPES, MODE_ICON } from './eventTypes'

// Icon for a plan item of any kind.
export default function ItemIcon({ item, className = 'hx-ic', weight = 'bold' }) {
  let C = MapPin
  if (item.k === 'ev') C = (EVENT_TYPES.find(t => t.value === item.type) || EVENT_TYPES[0]).Icon
  else if (item.k === 'in' || item.k === 'out') C = Bed
  else C = MODE_ICON[item.mode] || MapPin
  return <C className={className} weight={weight} />
}
