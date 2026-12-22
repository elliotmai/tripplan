import { useState } from 'react'
import { collection, addDoc, updateDoc, doc, serverTimestamp } from '../lib/store'
import { db } from '../lib/firebase'
import { logActivity, fieldDiff, fieldSummaryLines } from '../lib/activity'
import {
  Target, ForkKnife, Bus, Bed, NotePencil, Plus, X, Check,
} from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import { TextField, Chips } from '../ui/Fields'
import { useToast } from '../ui/useToast'
import { CATEGORIES, BLANK_IDEA, IDEA_FIELDS, isCategory, ideaLinks } from '../lib/ideas'

const CAT_ICON = {
  activity: Target, food: ForkKnife, transport: Bus, accommodation: Bed, note: NotePencil,
}

// Add or edit an idea. Used by the Ideas tab and by the Add picker on Plan.
export default function IdeaSheet({ tripId, trip = {}, currentUser, idea = null, onClose, onSaved }) {
  const editing = !!idea
  const toast = useToast()
  const [form, setForm] = useState(() => {
    if (!idea) return BLANK_IDEA
    const links = ideaLinks(idea)
    return {
      title: idea.title || '', note: idea.note || '', links: links.length ? links : [''],
      category: isCategory(idea.category) ? idea.category : 'activity',
      date: idea.date || '', time: idea.time || '',
    }
  })
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = patch => setForm(f => ({ ...f, ...patch }))
  const titleBad = touched && !form.title.trim() ? 'Type what the idea is.' : ''

  async function save(e) {
    e?.preventDefault()
    setTouched(true)
    if (!form.title.trim() || saving) return
    setSaving(true); setError('')
    try {
      const after = {
        title: form.title.trim(), note: form.note.trim(),
        links: form.links.map(l => l.trim()).filter(Boolean),
        category: form.category, date: form.date || '', time: form.time || '',
      }
      if (editing) {
        await updateDoc(doc(db, 'brainstorm_ideas', idea.id), { ...after, url: '', updated_at: serverTimestamp() })
        const { lines, prev } = fieldDiff(idea, after, IDEA_FIELDS)
        if (lines.length) {
          await logActivity(tripId, currentUser, {
            action: 'update', entity: 'idea', summary: `Edited the idea “${after.title}”`, details: lines,
            undo: { ops: [{ op: 'update', collection: 'brainstorm_ideas', docId: idea.id, data: prev }] },
          })
        }
        toast('Idea saved')
      } else {
        const payload = { trip_id: tripId, ...after, url: '', created_by: currentUser.id, liked_by: [currentUser.id], created_at: serverTimestamp() }
        const ref = await addDoc(collection(db, 'brainstorm_ideas'), payload)
        await logActivity(tripId, currentUser, {
          action: 'create', entity: 'idea', summary: `Floated the idea “${after.title}”`,
          details: fieldSummaryLines(payload, IDEA_FIELDS),
          undo: { ops: [{ op: 'delete', collection: 'brainstorm_ideas', docId: ref.id }] },
        })
        toast('Idea added')
      }
      onSaved?.()
      onClose()
    } catch {
      setError('Could not save the idea. Check your connection and try again.')
      setSaving(false)
    }
  }

  return (
    <Sheet title={editing ? 'Edit idea' : 'New idea'} subtitle="Float it now. The group can vote and decide later." onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Chips label="Kind" value={form.category} onChange={v => set({ category: v })}
          options={CATEGORIES.map(c => { const I = CAT_ICON[c.id]; return { value: c.id, label: c.label, icon: <I className="hx-ic" weight="bold" /> } })} />
        <TextField label="What is the idea?" value={form.title} data-focus placeholder="Sunrise hike up Mt. Batur"
          onChange={e => set({ title: e.target.value })} onBlur={() => setTouched(true)} error={titleBad} />
        <div className="hx-two">
          <TextField label="Day (optional)" type="date" value={form.date} min={trip.start_date || undefined} max={trip.end_date || undefined}
            onChange={e => set({ date: e.target.value })} />
          <TextField label="Time (optional)" type="time" value={form.time} onChange={e => set({ time: e.target.value })} />
        </div>
        <TextField label="Note (optional)" area rows={3} value={form.note} placeholder="Why it could be great"
          onChange={e => set({ note: e.target.value })} />
        <div className="hx-fld">
          <label>Links (optional)</label>
          {form.links.map((link, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: i ? 8 : 0 }}>
              <input type="url" inputMode="url" aria-label={`Link ${i + 1}`} value={link} placeholder="https://"
                onChange={e => set({ links: form.links.map((l, idx) => idx === i ? e.target.value : l) })} />
              {form.links.length > 1 && (
                <button type="button" className="hx-nb" aria-label={`Remove link ${i + 1}`}
                  onClick={() => set({ links: form.links.filter((_, idx) => idx !== i) })}>
                  <X className="hx-ic hx-s" weight="bold" />
                </button>
              )}
            </div>
          ))}
          <button type="button" className="hx-link" onClick={() => set({ links: [...form.links, ''] })}>
            <Plus className="hx-ic hx-s" weight="bold" />Add another link
          </button>
        </div>
        {error && <p className="hx-err" role="alert">{error}</p>}
        <div className="hx-acts">
          <button type="submit" className="hx-btn hx-pri" disabled={saving}>
            <Check className="hx-ic" weight="bold" />{saving ? 'Saving…' : editing ? 'Save idea' : 'Add idea'}
          </button>
          <button type="button" className="hx-btn hx-sec" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  )
}
