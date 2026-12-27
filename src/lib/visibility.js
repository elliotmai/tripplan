// Private events. An event's `visibility` is null (everyone on the trip),
// 'people' (only who it is for, plus whoever made it; others learn those people
// are busy) or 'secret' (the same people, and others learn nothing).
// The database enforces this (Hive's wander_private_events migration): a private
// event never reaches the device of someone who can't see it. What is here only
// puts it into words and spots clashes.
import { hmToH, fmtH } from './plan.js'

export const VISIBILITY_WORDS = { people: 'Only who it’s for', secret: 'Secret' }
export const visibilityWords = v => VISIBILITY_WORDS[v] || 'Everyone on the trip'

const andList = a => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`)
const first = (id, members, meId) => (id === meId ? 'you' : members.find(m => m.id === id)?.full_name?.split(' ')[0] || 'someone')
const meFirst = (ids, meId) => [...ids].sort((a, b) => (b === meId) - (a === meId))

// "you and Nate": everyone who can see a private event.
export function seenBy({ assigned_to, created_by }, members, meId) {
  if (assigned_to?.[0] === '__all__') return 'everyone on the trip'
  const ids = new Set([...[assigned_to || []].flat(), created_by].filter(Boolean))
  return andList(meFirst(ids, meId).map(id => first(id, members, meId)))
}

// What stands in the way of an event for `who` at this time: private busy times
// (people and hours, all the database gives) and plans you can see anyway.
// An event with no time only clashes with busy times, not with every plan that day.
export function clashes({ who, date, time, endTime, items, busy, meId, skip }) {
  const s = hmToH(time), e = hmToH(endTime) ?? (s == null ? null : s + 1)
  const hits = (a, b) => s == null || (s < b && a < e)
  const out = new Map()
  const add = (key, id, x) => {
    if (!out.has(key)) out.set(key, { ...x, meId, ids: [] })
    if (!out.get(key).ids.includes(id)) out.get(key).ids.push(id)
  }
  for (const b of busy) {
    if (b.date !== date || !who.includes(b.user_id)) continue
    const bs = hmToH(b.start_time), be = hmToH(b.end_time) ?? (bs == null ? null : bs + 1)
    if (hits(bs ?? 0, be ?? 24)) add(`busy ${bs} ${be}`, b.user_id, { s: bs, e: be })
  }
  if (s != null) {
    for (const i of items) {
      if (i.date !== date || i.s == null || !['ev', 'leg'].includes(i.k) || (skip && i.evId === skip)) continue
      if (hits(i.s, i.eArc ?? i.e ?? i.s + 1)) i.who.filter(id => who.includes(id)).forEach(id => add(i.id, id, { s: i.s, e: i.e, title: i.title }))
    }
  }
  return [...out.values()]
}

// "Nadia and Cameron are busy 14:00 to 22:00."
export function clashLine({ ids, meId, title, s, e }, members, hour12) {
  const names = andList(meFirst(ids, meId).map(id => first(id, members, meId)))
  const many = ids.length > 1 || ids.includes(meId)
  const when = s == null ? 'all day' : e != null ? `${fmtH(s, hour12)} to ${fmtH(e, hour12)}` : `at ${fmtH(s, hour12)}`
  return `${names[0].toUpperCase()}${names.slice(1)} ${title ? `${many ? 'have' : 'has'} ${title},` : many ? 'are busy' : 'is busy'} ${when}.`
}
