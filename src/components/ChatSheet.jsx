import { useEffect, useRef, useState } from 'react'
import { X, PaperPlaneRight, Paperclip, Check, Sparkle, CircleNotch } from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import { askAssistant, confirmDraft, prepareImage } from '../lib/chat'

const EXAMPLES = [
  'Nate and I are going to Tampa the 30th to the 3rd',
  'The movie time has changed to 8:15',
  'When does Zane land?',
]

const MAX_IMAGES = 3

// Plain text history for Claude: what was said, plus which drafts got saved so
// it doesn’t offer them again.
function toHistory(messages) {
  return messages
    .filter(m => m.text)
    .map(m => {
      const saved = (m.drafts || []).filter(d => d.state === 'saved').map(d => `[Saved: ${d.summary.split('\n')[0]}]`)
      return { role: m.role, content: [m.text, ...saved].join('\n') }
    })
}

export default function ChatSheet({ onClose, onChanged, context }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [images, setImages] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef(null)
  const endRef = useRef(null)

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [messages, busy])

  async function addFiles(files) {
    setError('')
    const picked = [...files].filter(f => f.type.startsWith('image/')).slice(0, MAX_IMAGES - images.length)
    try {
      const prepared = await Promise.all(picked.map(prepareImage))
      setImages(prev => [...prev, ...prepared].slice(0, MAX_IMAGES))
    } catch (e) { setError(e.message) }
  }

  async function send(text = input) {
    const said = text.trim()
    if (!said || busy) return
    const mine = { role: 'user', text: context ? `${said}\n(Context: the person is looking at ${context}.)` : said, shown: said, previews: images.map(i => i.preview) }
    const next = [...messages, mine]
    setMessages(next); setInput(''); setError(''); setBusy(true)
    const sent = images
    setImages([])
    try {
      const out = await askAssistant(toHistory(next), sent.map(({ media_type, data }) => ({ media_type, data })))
      setMessages(m => [...m, { role: 'assistant', text: out.reply, drafts: out.drafts.map(d => ({ ...d, state: 'open' })) }])
    } catch (e) { setError(e.message) }
    setBusy(false)
  }

  function setDraft(msgIndex, id, patch) {
    setMessages(ms => ms.map((m, i) => i !== msgIndex ? m : { ...m, drafts: m.drafts.map(d => d.id === id ? { ...d, ...patch } : d) }))
  }

  async function confirm(msgIndex, d) {
    setDraft(msgIndex, d.id, { state: 'saving', note: '' })
    try {
      const out = await confirmDraft(d.id)
      setDraft(msgIndex, d.id, out.ok ? { state: 'saved', note: out.text } : { state: 'open', note: out.text })
      if (out.ok) onChanged?.()
    } catch (e) { setDraft(msgIndex, d.id, { state: 'open', note: e.message }) }
  }

  const empty = messages.length === 0

  return (
    <Sheet title="Ask" subtitle="Tell Wander about a booking in plain words." onClose={onClose} wide>
      <div style={{ minHeight: 240 }}>
        {empty && (
          <div style={{ marginTop: 14 }}>
            <p className="hx-muted">Tell me about a trip, or attach a screenshot of a booking. I will draft it and you confirm before anything is saved.</p>
            <div className="hx-menuList" style={{ marginTop: 12 }}>
              {EXAMPLES.map((e, i) => (
                <button key={e} type="button" className="hx-menuItem" data-focus={i ? undefined : ''} onClick={() => send(e)}>
                  <Sparkle className="hx-ic" weight="bold" /><span><b>“{e}”</b></span>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: m.role === 'user' ? 'flex-end' : 'flex-start', marginTop: 12 }}>
            {m.previews?.length > 0 && (
              <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
                {m.previews.map(p => <img key={p} src={p} alt="Attached screenshot" style={{ height: 64, borderRadius: 10 }} />)}
              </div>
            )}
            <div style={{
              padding: '10px 14px', borderRadius: 16, maxWidth: '88%', whiteSpace: 'pre-wrap', fontSize: 'var(--t-md)',
              background: m.role === 'user' ? 'var(--foil)' : 'var(--surf2)', color: m.role === 'user' ? 'var(--dk)' : 'var(--ink)', fontWeight: m.role === 'user' ? 600 : 400,
            }}>
              {m.shown || m.text}
            </div>
            {(m.drafts || []).map(d => (
              <div key={d.id} className="hx-draft" style={{ width: '100%' }}>
                <p className="hx-tiny" style={{ textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--gold-hi)', fontWeight: 700 }}>Draft</p>
                <p style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{d.summary}</p>
                {d.note && <p className={d.state === 'saved' ? 'hx-okmsg' : 'hx-warnTxt'} style={{ marginTop: 8 }}>{d.note}</p>}
                {d.state === 'saved' ? (
                  <p className="hx-okmsg" style={{ marginTop: 12 }}><Check className="hx-ic hx-s" weight="bold" />Saved</p>
                ) : d.state === 'dismissed' ? (
                  <p className="hx-muted" style={{ marginTop: 12 }}>Dismissed</p>
                ) : (
                  <div className="hx-acts" style={{ marginTop: 12 }}>
                    <button type="button" className="hx-btn hx-pri" onClick={() => confirm(i, d)} disabled={d.state === 'saving'}>
                      {d.state === 'saving' ? 'Saving…' : 'Confirm'}
                    </button>
                    <button type="button" className="hx-btn hx-sec" onClick={() => setDraft(i, d.id, { state: 'dismissed', note: '' })} disabled={d.state === 'saving'}>Dismiss</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}

        {busy && (
          <p className="hx-muted" role="status" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 14 }}>
            <CircleNotch className="hx-ic hx-s hx-spin" weight="bold" />Working on it…
          </p>
        )}
        {error && <div className="hx-banner hx-err2" role="alert" style={{ marginTop: 14, borderRadius: 12 }}>{error}</div>}
        <div ref={endRef} />
      </div>

      <div style={{ position: 'sticky', bottom: -1, background: 'var(--bg)', paddingTop: 12, marginTop: 16, boxShadow: '0 -1px 0 var(--line)' }}>
        {images.length > 0 && (
          <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
            {images.map(im => (
              <div key={im.preview} style={{ position: 'relative' }}>
                <img src={im.preview} alt="Screenshot to send" style={{ height: 56, borderRadius: 10 }} />
                <button type="button" className="hx-nb" onClick={() => setImages(prev => prev.filter(x => x !== im))} aria-label="Remove screenshot"
                  style={{ position: 'absolute', top: -14, right: -14, background: 'var(--surf2)' }}>
                  <X className="hx-ic hx-s" weight="bold" />
                </button>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
          <button type="button" className="hx-nb" onClick={() => fileRef.current?.click()} disabled={images.length >= MAX_IMAGES} aria-label="Attach a screenshot"
            title={images.length >= MAX_IMAGES ? `At most ${MAX_IMAGES} screenshots` : 'Attach a screenshot'}>
            <Paperclip className="hx-ic" weight="bold" />
          </button>
          <div className="hx-fld" style={{ flex: 1, margin: 0 }}>
          <textarea value={input} rows={1} placeholder="Message or paste a screenshot" aria-label="Message"
            onChange={e => setInput(e.target.value)}
            onPaste={e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); addFiles(f) } }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
            style={{ maxHeight: 120, minHeight: 'var(--ctl-lg)', resize: 'none' }} />
          </div>
          <button type="button" className="hx-btn hx-pri hx-icon" onClick={() => send()} disabled={busy || !input.trim()} aria-label="Send"
            title={!input.trim() ? 'Type something to send' : undefined}>
            <PaperPlaneRight className="hx-ic" weight="bold" />
          </button>
        </div>
      </div>
    </Sheet>
  )
}
