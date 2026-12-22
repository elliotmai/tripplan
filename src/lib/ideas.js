import { format } from 'date-fns'

// Shared bits for the Ideas tab and the idea sheet.
export const CATEGORIES = [
  { id: 'activity', label: 'Activity' },
  { id: 'food', label: 'Food and drink' },
  { id: 'transport', label: 'Transport' },
  { id: 'accommodation', label: 'Stay' },
  { id: 'note', label: 'Note' },
]
export const catOf = id => CATEGORIES.find(c => c.id === id) || CATEGORIES[0]
export const isCategory = id => CATEGORIES.some(c => c.id === id)

export const BLANK_IDEA = { title: '', note: '', links: [''], category: 'activity', date: '', time: '' }

// Fields tracked in the change log for an idea.
export const IDEA_FIELDS = [
  { key: 'title', label: 'Title' },
  { key: 'note', label: 'Note' },
  { key: 'category', label: 'Category', format: v => catOf(v).label },
  { key: 'date', label: 'Date' },
  { key: 'time', label: 'Time' },
  { key: 'links', label: 'Links', format: v => (Array.isArray(v) ? v.filter(Boolean).join(', ') : (v || '')) },
]

export function ideaLinks(idea) {
  if (Array.isArray(idea.links)) return idea.links.filter(Boolean)
  if (idea.url) return [idea.url]
  return []
}

export function linkLabel(url) {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'Link' }
}

export function formatWhen(date, time) {
  if (!date) return ''
  let label = date
  try { label = format(new Date(date + 'T12:00:00'), 'EEE, MMM d') } catch { /* keep raw */ }
  if (!time) return label
  const [h, m] = time.split(':').map(Number)
  if (Number.isNaN(h)) return label
  const ampm = h < 12 ? 'AM' : 'PM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${label} · ${h12}:${String(m).padStart(2, '0')} ${ampm}`
}
