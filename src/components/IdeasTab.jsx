import { useState, useEffect, useReducer } from 'react'
import {
  collection, query, where, getDocs, addDoc, updateDoc, deleteDoc, doc,
  serverTimestamp, arrayUnion, arrayRemove,
} from '../lib/store'
import { db } from '../lib/firebase'
import { logActivity, fieldSummaryLines, undoActivity } from '../lib/activity'
import { format } from 'date-fns'
import {
  Plus, ArrowFatUp, ChatCircle, Trash, X, Check, PaperPlaneRight, ArrowSquareOut,
  PencilSimple, CalendarPlus, Archive, ArrowCounterClockwise, Lightbulb, ChartBar,
} from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import { TextField } from '../ui/Fields'
import { useToast } from '../ui/useToast'
import IdeaSheet from './IdeaSheet'
import { CATEGORIES, catOf, isCategory, IDEA_FIELDS, ideaLinks, linkLabel, formatWhen } from '../lib/ideas'

// Ideas + Polls on one tab: dream it up, then decide.

export default function IdeasTab({
  tripId, trip = {}, days = [], members = [], currentUser,
  readOnly = false, onPollsChanged,
}) {
  const toast = useToast()
  const [ideas, setIdeas] = useState([])
  const [comments, setComments] = useState({})
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [ideaSheet, setIdeaSheet] = useState(null)       // null | 'new' | idea
  const [openThread, setOpenThread] = useState(null)
  const [scheduling, setScheduling] = useState(null)     // idea
  const [saving, setSaving] = useState(false)

  const [polls, setPolls] = useState([])
  const [votes, setVotes] = useState([])
  const [pollSheet, setPollSheet] = useState(null)       // null | 'new' | poll
  const [confirmPoll, setConfirmPoll] = useState(null)
  const [showArchived, setShowArchived] = useState(false)

  const activeIdeas = ideas.filter(i => !i.archived)
  const archivedIdeas = ideas.filter(i => i.archived)
  const nameOf = id => members.find(m => m.id === id)?.full_name?.split(' ')[0] || 'Someone'

  const [reloadIdeasVersion, reloadIdeas] = useReducer(v => v + 1, 0)
  useEffect(() => {
    ;(async () => {
      try {
        const [ideaSnap, commentSnap] = await Promise.all([
          getDocs(query(collection(db, 'brainstorm_ideas'), where('trip_id', '==', tripId))),
          getDocs(query(collection(db, 'brainstorm_comments'), where('trip_id', '==', tripId))),
        ])
        const list = ideaSnap.docs.map(d => ({ id: d.id, ...d.data() }))
        list.sort((a, b) =>
          (b.liked_by?.length || 0) - (a.liked_by?.length || 0) ||
          (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0))
        const byIdea = {}
        commentSnap.docs.map(d => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.created_at?.seconds || 0) - (b.created_at?.seconds || 0))
          .forEach(c => { (byIdea[c.idea_id] ||= []).push(c) })
        setIdeas(list); setComments(byIdea); setLoadError('')
      } catch { setLoadError('Could not load ideas.') }
      setLoaded(true)
    })()
  }, [tripId, reloadIdeasVersion])

  const [reloadPollsVersion, reloadPolls] = useReducer(v => v + 1, 0)
  useEffect(() => {
    ;(async () => {
      try {
        const [pollSnap, voteSnap] = await Promise.all([
          getDocs(query(collection(db, 'polls'), where('trip_id', '==', tripId))),
          getDocs(query(collection(db, 'poll_votes'), where('trip_id', '==', tripId))),
        ])
        const pollList = pollSnap.docs.map(d => ({ id: d.id, ...d.data() }))
        const withOptions = await Promise.all(pollList.map(async poll => {
          const optSnap = await getDocs(query(collection(db, 'poll_options'), where('poll_id', '==', poll.id)))
          return { ...poll, poll_options: optSnap.docs.map(d => ({ id: d.id, ...d.data() })) }
        }))
        withOptions.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0))
        setPolls(withOptions)
        setVotes(voteSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      } catch { /* polls stay as they were */ }
    })()
  }, [tripId, reloadPollsVersion])

  // ── Ideas data ────────────────────────────────────────────────────────────

  async function toggleLike(idea) {
    const mine = idea.liked_by?.includes(currentUser.id)
    setIdeas(prev => prev.map(i => i.id !== idea.id ? i : {
      ...i,
      liked_by: mine
        ? i.liked_by.filter(x => x !== currentUser.id)
        : [...(i.liked_by || []), currentUser.id],
    }))
    await updateDoc(doc(db, 'brainstorm_ideas', idea.id), {
      liked_by: mine ? arrayRemove(currentUser.id) : arrayUnion(currentUser.id),
    })
  }

  async function deleteIdea(id) {
    const before = ideas.find(i => i.id === id)
    const thread = comments[id] || []
    await deleteDoc(doc(db, 'brainstorm_ideas', id))
    await Promise.all(thread.map(c => deleteDoc(doc(db, 'brainstorm_comments', c.id))))
    // Undo restores the idea and every comment that hung off it.
    const ops = []
    if (before) {
      const { id: _i, ...ideaData } = before
      ops.push({ op: 'set', collection: 'brainstorm_ideas', docId: id, data: ideaData })
    }
    thread.forEach(c => {
      const { id: cid, ...cData } = c
      ops.push({ op: 'set', collection: 'brainstorm_comments', docId: cid, data: cData })
    })
    const logId = await logActivity(tripId, currentUser, {
      action: 'delete', entity: 'idea',
      summary: `Deleted the idea “${before?.title || 'idea'}”`,
      details: [
        ...fieldSummaryLines(before, IDEA_FIELDS),
        ...(thread.length ? [`${thread.length} comment${thread.length !== 1 ? 's' : ''} removed`] : []),
      ],
      undo: ops.length ? { ops } : null,
    })
    reloadIdeas()
    return { logId, ops }
  }

  // Archiving tucks an idea away without losing its votes or comments. Any
  // traveler can do it (it's reversible), not just the idea's author.
  async function setArchived(idea, archived) {
    await updateDoc(doc(db, 'brainstorm_ideas', idea.id), { archived })
    await logActivity(tripId, currentUser, {
      action: 'update', entity: 'idea',
      summary: `${archived ? 'Archived' : 'Restored'} the idea “${idea.title}”`,
      undo: { ops: [{ op: 'update', collection: 'brainstorm_ideas', docId: idea.id, data: { archived: !archived } }] },
    })
    reloadIdeas()
  }

  async function addToTrip(idea, date, time) {
    const notesParts = [idea.note, ...ideaLinks(idea)].filter(Boolean)
    const payload = {
      trip_id: tripId,
      date,
      title: idea.title,
      time: time || null,
      end_time: null,
      location: null,
      notes: notesParts.length ? notesParts.join('\n') : null,
      type: isCategory(idea.category) ? idea.category : 'activity',
      assigned_to: [],
      timezone: trip.timezone || null,
      created_by: currentUser.id,
      created_at: serverTimestamp(),
    }
    const ref = await addDoc(collection(db, 'itinerary_events'), payload)
    await logActivity(tripId, currentUser, {
      action: 'create', entity: 'event',
      summary: `Added “${idea.title}” to the itinerary`,
      details: [`Day: ${date}`, ...(time ? [`Time: ${time}`] : []), 'From an idea'],
      undo: { ops: [{ op: 'delete', collection: 'itinerary_events', docId: ref.id }] },
    })
    setScheduling(null)
    toast('Added to the plan')
    onPollsChanged?.()
  }

  async function addComment(ideaId, text) {
    if (!text.trim()) return
    await addDoc(collection(db, 'brainstorm_comments'), {
      trip_id: tripId, idea_id: ideaId, text: text.trim(),
      created_by: currentUser.id, created_at: serverTimestamp(),
    })
    reloadIdeas()
  }

  async function deleteComment(id) {
    await deleteDoc(doc(db, 'brainstorm_comments', id)); reloadIdeas()
  }

  // ── Polls data ────────────────────────────────────────────────────────────

  // Create a poll out of chosen ideas (and/or free-text options).
  async function createPoll({ question, options, day }) {
    setSaving(true)
    const pollRef = await addDoc(collection(db, 'polls'), {
      trip_id: tripId,
      question: question.trim(),
      day: day || '',
      created_by: currentUser.id,
      created_at: serverTimestamp(),
    })
    const optRefs = await Promise.all(options.map(o =>
      addDoc(collection(db, 'poll_options'), {
        poll_id: pollRef.id,
        text: o.text,
        ...(o.idea_id ? { idea_id: o.idea_id } : {}),
      })
    ))
    await logActivity(tripId, currentUser, {
      action: 'create', entity: 'poll',
      summary: `Started the poll “${question.trim()}”`,
      details: [
        ...(day ? [`Day: ${day}`] : []),
        `Options: ${options.map(o => o.text).join(', ')}`,
      ],
      undo: {
        ops: [
          { op: 'delete', collection: 'polls', docId: pollRef.id },
          ...optRefs.map(r => ({ op: 'delete', collection: 'poll_options', docId: r.id })),
        ],
      },
    })
    setPollSheet(null); setSaving(false)
    reloadPolls(); onPollsChanged?.()
  }

  async function vote(pollId, optionId) {
    const existing = votes.filter(v => v.poll_id === pollId && v.user_id === currentUser.id)
    await Promise.all(existing.map(v => deleteDoc(doc(db, 'poll_votes', v.id))))
    await addDoc(collection(db, 'poll_votes'), {
      poll_id: pollId, option_id: optionId, user_id: currentUser.id,
      trip_id: tripId, created_at: serverTimestamp(),
    })
    reloadPolls(); onPollsChanged?.()
  }

  // Apply an edit from PollForm. Options keep their ids when renamed so their
  // votes survive; removed options take their votes with them.
  async function updatePoll(poll, { question, options, day }) {
    setSaving(true)
    const oldOptions = poll.poll_options || []
    const keptIds = new Set(options.filter(o => o.id).map(o => o.id))
    const removed = oldOptions.filter(o => !keptIds.has(o.id))
    const removedVotes = votes.filter(v => removed.some(o => o.id === v.option_id))
    const renamed = options.filter(o => o.id && oldOptions.find(x => x.id === o.id)?.text !== o.text)
    const added = options.filter(o => !o.id)

    await Promise.all([
      ...removedVotes.map(v => deleteDoc(doc(db, 'poll_votes', v.id))),
      ...removed.map(o => deleteDoc(doc(db, 'poll_options', o.id))),
      ...renamed.map(o => updateDoc(doc(db, 'poll_options', o.id), { text: o.text })),
    ])
    const addedRefs = await Promise.all(added.map(o =>
      addDoc(collection(db, 'poll_options'), {
        poll_id: poll.id, text: o.text, ...(o.idea_id ? { idea_id: o.idea_id } : {}),
      })
    ))
    await updateDoc(doc(db, 'polls', poll.id), { question: question.trim(), day: day || '' })

    const details = []
    if (poll.question !== question.trim()) details.push(`Question: “${poll.question}” → “${question.trim()}”`)
    if ((poll.day || '') !== (day || '')) details.push(`Day: ${poll.day || '—'} → ${day || '—'}`)
    renamed.forEach(o => details.push(`Renamed “${oldOptions.find(x => x.id === o.id).text}” → “${o.text}”`))
    added.forEach(o => details.push(`Added option “${o.text}”`))
    removed.forEach(o => details.push(`Removed option “${o.text}”`))
    if (removedVotes.length) details.push(`${removedVotes.length} vote${removedVotes.length !== 1 ? 's' : ''} removed`)

    if (details.length) {
      await logActivity(tripId, currentUser, {
        action: 'update', entity: 'poll',
        summary: `Edited the poll “${question.trim()}”`,
        details,
        // Undo puts back the old question/day, names, removed options and
        // their votes, and drops any options that were added.
        undo: { ops: [
          { op: 'update', collection: 'polls', docId: poll.id, data: { question: poll.question, day: poll.day || '' } },
          ...renamed.map(o => ({ op: 'update', collection: 'poll_options', docId: o.id, data: { text: oldOptions.find(x => x.id === o.id).text } })),
          ...removed.map(o => ({ op: 'set', collection: 'poll_options', docId: o.id, data: {
            poll_id: o.poll_id, text: o.text, ...(o.idea_id ? { idea_id: o.idea_id } : {}),
          } })),
          ...removedVotes.map(v => ({ op: 'set', collection: 'poll_votes', docId: v.id, data: {
            poll_id: v.poll_id, option_id: v.option_id, user_id: v.user_id,
            trip_id: v.trip_id, created_at: v.created_at,
          } })),
          ...addedRefs.map(r => ({ op: 'delete', collection: 'poll_options', docId: r.id })),
        ] },
      })
    }
    setPollSheet(null); setSaving(false)
    reloadPolls(); onPollsChanged?.()
  }

  async function deletePoll(poll) {
    const pollVotes = votes.filter(v => v.poll_id === poll.id)
    const options = poll.poll_options || []
    await Promise.all([
      ...pollVotes.map(v => deleteDoc(doc(db, 'poll_votes', v.id))),
      ...options.map(o => deleteDoc(doc(db, 'poll_options', o.id))),
    ])
    await deleteDoc(doc(db, 'polls', poll.id))
    // Undo re-creates the poll, its options and everyone's votes.
    const ops = [
      { op: 'set', collection: 'polls', docId: poll.id, data: {
        trip_id: poll.trip_id, question: poll.question, day: poll.day || '',
        created_by: poll.created_by, created_at: poll.created_at,
      } },
      ...options.map(o => ({ op: 'set', collection: 'poll_options', docId: o.id, data: {
        poll_id: o.poll_id, text: o.text, ...(o.idea_id ? { idea_id: o.idea_id } : {}),
      } })),
      ...pollVotes.map(v => ({ op: 'set', collection: 'poll_votes', docId: v.id, data: {
        poll_id: v.poll_id, option_id: v.option_id, user_id: v.user_id,
        trip_id: v.trip_id, created_at: v.created_at,
      } })),
    ]
    await logActivity(tripId, currentUser, {
      action: 'delete', entity: 'poll',
      summary: `Deleted the poll “${poll.question}”`,
      details: [
        `Options: ${options.map(o => o.text).join(', ')}`,
        ...(pollVotes.length ? [`${pollVotes.length} vote${pollVotes.length !== 1 ? 's' : ''} removed`] : []),
      ],
      undo: { ops },
    })
    reloadPolls(); onPollsChanged?.()
  }

  return (
    <div>
      <div className="hx-sectHead">
        <h2>Ideas</h2>
        {!readOnly && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="hx-btn hx-sec hx-sm" onClick={() => setPollSheet('new')}>
              <ChartBar className="hx-ic" weight="bold" />Poll
            </button>
            <button type="button" className="hx-btn hx-pri hx-sm" onClick={() => setIdeaSheet('new')}>
              <Plus className="hx-ic" weight="bold" />Idea
            </button>
          </div>
        )}
      </div>

      {!loaded && <div role="status" aria-label="Loading ideas"><div className="hx-skel" style={{ height: 120, marginTop: 14 }} /><div className="hx-skel" style={{ height: 120, marginTop: 12 }} /></div>}
      {loadError && (
        <div className="hx-banner hx-err2" role="alert" style={{ marginTop: 14 }}>
          <span>{loadError}</span>
          <button type="button" className="hx-btn hx-sec hx-sm" onClick={reloadIdeas}>Try again</button>
        </div>
      )}

      {polls.length > 0 && (
        <>
          <h3 className="hx-sh hx-sm">Polls</h3>
          {polls.map(poll => (
            <PollCard key={poll.id} poll={poll} votes={votes} currentUser={currentUser} readOnly={readOnly}
              onVote={optId => vote(poll.id, optId)}
              onEdit={() => setPollSheet(poll)}
              onDelete={() => setConfirmPoll(poll)} />
          ))}
        </>
      )}

      {loaded && (ideas.length > 0 || polls.length > 0) && <h3 className="hx-sh hx-sm">Brainstorm</h3>}

      {loaded && activeIdeas.length === 0 && (
        <div className="hx-empty">
          <Lightbulb className="hx-ic" weight="bold" style={{ width: 44, height: 44, margin: '0 auto 12px', color: 'var(--gold)' }} />
          <h2>{archivedIdeas.length ? 'No open ideas' : 'No ideas yet'}</h2>
          <p>Toss out places, activities, or anything you are dreaming up. Upvote the best, then bundle them into a poll to decide.</p>
          {!readOnly && <button type="button" className="hx-btn hx-pri" onClick={() => setIdeaSheet('new')}><Plus className="hx-ic" weight="bold" />Add an idea</button>}
        </div>
      )}

      {activeIdeas.map(idea => {
        const cat = catOf(idea.category)
        const liked = idea.liked_by?.includes(currentUser.id)
        const likes = idea.liked_by?.length || 0
        const thread = comments[idea.id] || []
        const canEdit = idea.created_by === currentUser.id && !readOnly
        const open = openThread === idea.id
        return (
          <article key={idea.id} className="hx-idea">
            <div className="hx-meta" style={{ marginTop: 0 }}>
              <span>{cat.label}</span>
              {idea.date && <span>· {formatWhen(idea.date, idea.time)}</span>}
            </div>
            <h3 style={{ marginTop: 4 }}>{idea.title}</h3>
            {idea.note && <p style={{ marginTop: 6, color: 'var(--ink2)', whiteSpace: 'pre-wrap' }}>{idea.note}</p>}
            {ideaLinks(idea).length > 0 && (
              <div className="hx-links" style={{ display: 'flex', flexWrap: 'wrap', gap: '0 16px', marginTop: 6 }}>
                {ideaLinks(idea).map((url, i) => (
                  <a key={i} href={url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold-hi)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 36, fontWeight: 600 }}>
                    <ArrowSquareOut className="hx-ic hx-s" weight="bold" />{linkLabel(url)}
                  </a>
                ))}
              </div>
            )}
            <p className="hx-tiny" style={{ marginTop: 8 }}>Suggested by {nameOf(idea.created_by)}</p>
            <div className="hx-row2">
              <button type="button" className="hx-btn hx-sm hx-sec" aria-pressed={liked} disabled={readOnly}
                style={liked ? { background: 'var(--foil)', color: 'var(--dk)', boxShadow: 'none' } : undefined}
                aria-label={`${liked ? 'Remove your upvote' : 'Upvote'}. ${likes} upvotes`}
                onClick={() => toggleLike(idea)}>
                <ArrowFatUp className="hx-ic" weight={liked ? 'fill' : 'bold'} />{likes}
              </button>
              <button type="button" className="hx-btn hx-sm hx-sec" aria-expanded={open} onClick={() => setOpenThread(open ? null : idea.id)}>
                <ChatCircle className="hx-ic" weight="bold" />{thread.length ? `${thread.length} ${thread.length === 1 ? 'comment' : 'comments'}` : 'Comment'}
              </button>
              {!readOnly && (
                <button type="button" className="hx-btn hx-sm hx-sec" onClick={() => setScheduling(idea)}>
                  <CalendarPlus className="hx-ic" weight="bold" />Add to trip
                </button>
              )}
              {!readOnly && (
                <span style={{ marginLeft: 'auto', display: 'flex', gap: 2 }}>
                  {canEdit && <button type="button" className="hx-nb" aria-label={`Edit ${idea.title}`} onClick={() => setIdeaSheet(idea)}><PencilSimple className="hx-ic hx-s" weight="bold" /></button>}
                  <button type="button" className="hx-nb" aria-label={`Archive ${idea.title}`} onClick={() => setArchived(idea, true)}><Archive className="hx-ic hx-s" weight="bold" /></button>
                  {canEdit && <button type="button" className="hx-nb" style={{ color: 'var(--ember)' }} aria-label={`Delete ${idea.title}`} onClick={() => confirmDelete(idea)}><Trash className="hx-ic hx-s" weight="bold" /></button>}
                </span>
              )}
            </div>
            {open && (
              <Thread thread={thread} nameOf={nameOf} currentUserId={currentUser.id} readOnly={readOnly}
                onAdd={text => addComment(idea.id, text)} onDelete={deleteComment} />
            )}
          </article>
        )
      })}

      {archivedIdeas.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <button type="button" className="hx-link" aria-expanded={showArchived} onClick={() => setShowArchived(s => !s)}>
            <Archive className="hx-ic hx-s" weight="bold" />{showArchived ? 'Hide' : 'Show'} archived ({archivedIdeas.length})
          </button>
          {showArchived && archivedIdeas.map(idea => (
            <div key={idea.id} className="hx-person" style={{ marginTop: 8 }}>
              <div className="hx-grow">
                <b>{idea.title}</b>
                <span>{catOf(idea.category).label} · {idea.liked_by?.length || 0} {(idea.liked_by?.length || 0) === 1 ? 'upvote' : 'upvotes'} · by {nameOf(idea.created_by)}</span>
              </div>
              {!readOnly && (
                <button type="button" className="hx-btn hx-sm hx-sec" onClick={() => setArchived(idea, false)}>
                  <ArrowCounterClockwise className="hx-ic" weight="bold" />Restore
                </button>
              )}
              {idea.created_by === currentUser.id && !readOnly && (
                <button type="button" className="hx-nb" style={{ color: 'var(--ember)' }} aria-label={`Delete ${idea.title}`} onClick={() => confirmDelete(idea)}>
                  <Trash className="hx-ic hx-s" weight="bold" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {ideaSheet && !readOnly && (
        <IdeaSheet tripId={tripId} trip={trip} currentUser={currentUser}
          idea={ideaSheet === 'new' ? null : ideaSheet}
          onClose={() => setIdeaSheet(null)} onSaved={reloadIdeas} />
      )}
      {pollSheet && !readOnly && (
        <PollSheet poll={pollSheet === 'new' ? null : pollSheet} votes={votes} ideas={ideas} trip={trip} saving={saving}
          onSave={data => pollSheet === 'new' ? createPoll(data) : updatePoll(pollSheet, data)}
          onClose={() => setPollSheet(null)} />
      )}
      {scheduling && !readOnly && (
        <AddToTripSheet idea={scheduling} trip={trip} days={days}
          onAdd={(date, time) => addToTrip(scheduling, date, time)} onClose={() => setScheduling(null)} />
      )}
      {confirmPoll && (
        <Sheet title="Delete this poll?" onClose={() => setConfirmPoll(null)}>
          <p className="hx-muted" style={{ marginTop: 12 }}>“{confirmPoll.question}” and everyone's votes will be removed. You can undo this from History.</p>
          <div className="hx-acts">
            <button type="button" className="hx-btn hx-pri" style={{ background: 'var(--ember)' }} data-focus
              onClick={async () => { const p = confirmPoll; setConfirmPoll(null); await deletePoll(p); toast('Poll deleted') }}>
              <Trash className="hx-ic" weight="bold" />Delete poll
            </button>
            <button type="button" className="hx-btn hx-sec" onClick={() => setConfirmPoll(null)}>Keep it</button>
          </div>
        </Sheet>
      )}
    </div>
  )

  // Delete with an Undo toast (the change log has the same undo).
  async function confirmDelete(idea) {
    const res = await deleteIdea(idea.id)
    toast('Idea deleted', res?.ops?.length ? { undo: async () => { await undoActivity({ id: res.logId, undo: { ops: res.ops } }); reloadIdeas() } } : undefined)
  }
}

// ── Poll card ─────────────────────────────────────────────────────────────────
function PollCard({ poll, votes, currentUser, readOnly, onVote, onEdit, onDelete }) {
  const pollVotes = votes.filter(v => v.poll_id === poll.id)
  const myVote = pollVotes.find(v => v.user_id === currentUser.id)
  const total = pollVotes.length
  const canManage = poll.created_by === currentUser.id && !readOnly
  return (
    <article className="hx-idea">
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="hx-meta" style={{ marginTop: 0 }}>
            <span className="hx-pollTag"><ChartBar className="hx-ic hx-s" weight="bold" />Poll</span>
            {poll.day && <span>{formatWhen(poll.day, '')}</span>}
          </div>
          <h3 style={{ marginTop: 6 }}>{poll.question}</h3>
          <p className="hx-tiny" style={{ marginTop: 4 }}>{total} {total === 1 ? 'vote' : 'votes'}{myVote ? ' · you voted' : readOnly ? '' : ' · tap an option to vote'}</p>
        </div>
        {canManage && (
          <span style={{ display: 'flex', gap: 2 }}>
            <button type="button" className="hx-nb" aria-label="Edit poll" onClick={onEdit}><PencilSimple className="hx-ic hx-s" weight="bold" /></button>
            <button type="button" className="hx-nb" style={{ color: 'var(--ember)' }} aria-label="Delete poll" onClick={onDelete}><Trash className="hx-ic hx-s" weight="bold" /></button>
          </span>
        )}
      </div>
      {poll.poll_options?.map(option => {
        const optVotes = pollVotes.filter(v => v.option_id === option.id).length
        const pct = total ? Math.round((optVotes / total) * 100) : 0
        const mine = myVote?.option_id === option.id
        return (
          <button key={option.id} type="button" className={`hx-barRow ${mine ? 'hx-me' : ''}`} disabled={readOnly}
            aria-pressed={mine} aria-label={`${option.text}. ${pct} percent, ${optVotes} votes.${mine ? ' Your vote.' : ''}`}
            onClick={() => onVote(option.id)}>
            <span className="hx-fill" style={{ width: `${pct}%` }} />
            <span className="hx-lbl">
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', textAlign: 'left' }}>
                {mine && <Check className="hx-ic hx-s" weight="bold" />}{option.text}
              </span>
              <span>{pct}% <span className="hx-tiny">({optVotes})</span></span>
            </span>
          </button>
        )
      })}
    </article>
  )
}

// ── Poll builder ──────────────────────────────────────────────────────────────
// With `poll`, edits that poll: existing options keep their ids (votes survive a
// rename); anything unticked or cleared is removed.
function PollSheet({ poll, votes = [], ideas, trip, saving, onSave, onClose }) {
  const editing = !!poll
  const oldOptions = poll?.poll_options || []
  const ideaIds = new Set(ideas.map(i => i.id))
  const optionByIdea = Object.fromEntries(
    oldOptions.filter(o => o.idea_id && ideaIds.has(o.idea_id)).map(o => [o.idea_id, o]))
  const [question, setQuestion] = useState(poll?.question || '')
  const [picked, setPicked] = useState(() => new Set(Object.keys(optionByIdea)))
  const [extras, setExtras] = useState(() => {
    const rest = oldOptions.filter(o => !(o.idea_id && ideaIds.has(o.idea_id)))
    return rest.length ? rest.map(o => ({ id: o.id, text: o.text, idea_id: o.idea_id })) : [{ text: '' }]
  })
  const [day, setDay] = useState(poll?.day || '')
  const [listedIdeas] = useState(() => ideas.filter(i => !i.archived || optionByIdea[i.id]))
  const toggle = id => setPicked(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })

  const options = [
    ...listedIdeas.filter(i => picked.has(i.id)).map(i => optionByIdea[i.id]
      ? { id: optionByIdea[i.id].id, text: optionByIdea[i.id].text, idea_id: i.id }
      : { text: i.title, idea_id: i.id }),
    ...extras.filter(e => e.text.trim()).map(e => ({ ...e, text: e.text.trim() })),
  ]
  const canCreate = question.trim() && options.length >= 2
  const keptIds = new Set(options.filter(o => o.id).map(o => o.id))
  const dropped = oldOptions.filter(o => !keptIds.has(o.id))
  const lostVotes = votes.filter(v => dropped.some(o => o.id === v.option_id)).length

  return (
    <Sheet title={editing ? 'Edit poll' : 'New poll'} subtitle="Bundle a few options. Everyone votes once." onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); if (canCreate && !saving) onSave({ question, options, day }) }} noValidate>
        <TextField label="Question" value={question} data-focus placeholder="What should we do on Saturday?" onChange={e => setQuestion(e.target.value)} />
        {(trip.start_date) && (
          <TextField label="Day (optional)" type="date" value={day} min={trip.start_date || undefined} max={trip.end_date || undefined} onChange={e => setDay(e.target.value)} />
        )}
        <div className="hx-fld">
          <label>Options from ideas</label>
          {listedIdeas.length === 0 ? <p className="hx-why">No ideas yet. Add your own options below.</p> : (
            <div className="hx-pickList">
              {listedIdeas.map(idea => (
                <label key={idea.id}>
                  <input type="checkbox" checked={picked.has(idea.id)} onChange={() => toggle(idea.id)} />
                  <span>{idea.title} <span className="hx-tiny">{catOf(idea.category).label}</span></span>
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="hx-fld">
          <label>Other options</label>
          {extras.map((opt, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: i ? 8 : 0 }}>
              <input aria-label={`Other option ${i + 1}`} value={opt.text} placeholder="Add another option"
                onChange={e => setExtras(extras.map((o, idx) => idx === i ? { ...o, text: e.target.value } : o))} />
              {extras.length > 1 && (
                <button type="button" className="hx-nb" aria-label={`Remove option ${i + 1}`} onClick={() => setExtras(extras.filter((_, idx) => idx !== i))}>
                  <X className="hx-ic hx-s" weight="bold" />
                </button>
              )}
            </div>
          ))}
          <button type="button" className="hx-link" onClick={() => setExtras([...extras, { text: '' }])}><Plus className="hx-ic hx-s" weight="bold" />Add option</button>
        </div>
        {editing && lostVotes > 0 && (
          <p className="hx-warnTxt">Removing {dropped.length === 1 ? `“${dropped[0].text}”` : `${dropped.length} options`} will delete {lostVotes} {lostVotes === 1 ? 'vote' : 'votes'}.</p>
        )}
        <div className="hx-acts">
          <button type="submit" className="hx-btn hx-pri" disabled={saving || !canCreate}>
            <Check className="hx-ic" weight="bold" />{saving ? (editing ? 'Saving…' : 'Creating…') : editing ? 'Save poll' : options.length > 0 ? `Create poll (${options.length})` : 'Create poll'}
          </button>
          <button type="button" className="hx-btn hx-sec" onClick={onClose}>Cancel</button>
        </div>
        {!canCreate && <p className="hx-why">Add a question and at least two options to create the poll.</p>}
      </form>
    </Sheet>
  )
}

function AddToTripSheet({ idea, trip, days, onAdd, onClose }) {
  const fallback = days[0] ? format(days[0], 'yyyy-MM-dd') : ''
  const [date, setDate] = useState(idea.date || fallback)
  const [time, setTime] = useState(idea.time || '')
  const [busy, setBusy] = useState(false)
  const submit = async e => {
    e.preventDefault()
    if (!date || busy) return
    setBusy(true); await onAdd(date, time)
  }
  return (
    <Sheet title="Add to the plan" subtitle={idea.title} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="hx-two">
          <TextField label="Day" type="date" value={date} data-focus min={trip.start_date || undefined} max={trip.end_date || undefined} onChange={e => setDate(e.target.value)} />
          <TextField label="Time (optional)" type="time" value={time} onChange={e => setTime(e.target.value)} />
        </div>
        <div className="hx-acts">
          <button type="submit" className="hx-btn hx-pri" disabled={busy || !date}>
            <CalendarPlus className="hx-ic" weight="bold" />{busy ? 'Adding…' : 'Add to plan'}
          </button>
          <button type="button" className="hx-btn hx-sec" onClick={onClose}>Cancel</button>
        </div>
        {!date && <p className="hx-why">Pick a day to add it to the plan.</p>}
      </form>
    </Sheet>
  )
}

function Thread({ thread, nameOf, currentUserId, readOnly, onAdd, onDelete }) {
  const [text, setText] = useState('')
  const submit = e => { e.preventDefault(); if (!text.trim()) return; onAdd(text); setText('') }
  return (
    <div style={{ marginTop: 8 }}>
      {thread.map(c => (
        <div key={c.id} className="hx-cmt" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ flex: 1, minWidth: 0 }}><b>{nameOf(c.created_by)}</b> {c.text}</span>
          {c.created_by === currentUserId && !readOnly && (
            <button type="button" className="hx-nb" aria-label="Delete comment" onClick={() => onDelete(c.id)}><X className="hx-ic hx-s" weight="bold" /></button>
          )}
        </div>
      ))}
      {!readOnly && (
        <form onSubmit={submit} style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
          <div className="hx-fld" style={{ flex: 1, margin: 0 }}>
            <input aria-label="Add a comment" value={text} onChange={e => setText(e.target.value)} placeholder="Add a comment" />
          </div>
          <button type="submit" className="hx-btn hx-pri hx-icon" disabled={!text.trim()} aria-label="Send comment"><PaperPlaneRight className="hx-ic" weight="bold" /></button>
        </form>
      )}
    </div>
  )
}
