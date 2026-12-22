import { PersonSimpleWalk, ForkKnife, Bus, Bed, NotePencil, Airplane, Train, Car, Boat, Taxi, Subway, MapPin } from '@phosphor-icons/react'

export const EVENT_TYPES = [
  { value: 'activity', label: 'Activity', Icon: PersonSimpleWalk },
  { value: 'food', label: 'Food & Drink', Icon: ForkKnife },
  { value: 'transport', label: 'Transport', Icon: Bus },
  { value: 'accommodation', label: 'Stay', Icon: Bed },
  { value: 'note', label: 'Note', Icon: NotePencil },
]
export const TYPE_LABEL = Object.fromEntries(EVENT_TYPES.map(t => [t.value, t.label]))
export const MODE_ICON = { flight: Airplane, train: Train, bus: Bus, car: Car, ferry: Boat, subway: Subway, taxi: Taxi, walk: PersonSimpleWalk, other: MapPin }
