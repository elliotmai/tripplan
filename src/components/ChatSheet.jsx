import { useEffect, useRef, useState } from 'react'
import { X, Send, Paperclip, Check, Sparkles, Loader2 } from 'lucide-react'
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
    <div className="fixed inset-0 z-50 flex items-end justify-center"
      style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)' }}>
      <div role="dialog" aria-label="Trip assistant" className="w-full max-w-lg rounded-t-3xl slide-up overflow-hidden"
        style={{ background: '#1c1916', border: '1px solid rgba(108,195,201,0.12)', height: '88vh', display: 'flex', flexDirection: 'column' }}>

        <div className="flex items-center justify-between px-6 pt-5 pb-3 flex-shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles size={18} style={{ color: '#6cc3c9' }} />
            <h2 className="font-display text-2xl font-light" style={{ color: '#f2ede6', fontStyle: 'italic' }}>Trip assistant</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="w-11 h-11 rounded-full flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.06)' }}>
            <X size={16} style={{ color: '#8a8278' }} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 pb-3 space-y-3">
          {empty && (
            <div className="pt-2">
              <p className="text-sm mb-3" style={{ color: '#8a8278' }}>
                Tell me about a trip, or attach a screenshot of a booking. I’ll draft it and you confirm before anything is saved.
              </p>
              <div className="space-y-2">
                {EXAMPLES.map(e => (
                  <button key={e} onClick={() => send(e)}
                    className="w-full text-left px-4 rounded-xl text-sm"
                    style={{ minHeight: 44, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(108,195,201,0.15)', color: '#d4cfc8' }}>
                    “{e}”
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'flex flex-col items-end' : 'flex flex-col items-start'}>
              {m.previews?.length > 0 && (
                <div className="flex gap-2 mb-1">
                  {m.previews.map(p => <img key={p} src={p} alt="Attached screenshot" className="h-16 rounded-lg" />)}
                </div>
              )}
              <div className="px-4 py-2.5 rounded-2xl text-sm max-w-[85%] whitespace-pre-wrap"
                style={m.role === 'user'
                  ? { background: 'rgba(108,195,201,0.18)', color: '#f2ede6' }
                  : { background: 'rgba(255,255,255,0.05)', color: '#d4cfc8' }}>
                {m.shown || m.text}
              </div>
              {(m.drafts || []).map(d => (
                <div key={d.id} className="mt-2 w-full rounded-2xl p-4"
                  style={{ background: 'rgba(108,195,201,0.07)', border: '1px solid rgba(108,195,201,0.25)' }}>
                  <p className="text-xs tracking-widest uppercase mb-2" style={{ color: '#6cc3c9' }}>Draft</p>
                  <p className="text-sm whitespace-pre-wrap" style={{ color: '#f2ede6' }}>{d.summary}</p>
                  {d.note && <p className="text-xs mt-2" style={{ color: d.state === 'saved' ? '#6cc3c9' : '#c47c5a' }}>{d.note}</p>}
                  {d.state === 'saved' ? (
                    <p className="flex items-center gap-1 text-sm mt-3" style={{ color: '#6cc3c9' }}><Check size={14} />Saved</p>
                  ) : d.state === 'dismissed' ? (
                    <p className="text-sm mt-3" style={{ color: '#5a5248' }}>Dismissed</p>
                  ) : (
                    <div className="flex gap-2 mt-3">
                      <button onClick={() => confirm(i, d)} disabled={d.state === 'saving'}
                        className="flex-1 rounded-xl text-sm font-medium"
                        style={{ minHeight: 44, background: d.state === 'saving' ? '#3d3830' : 'linear-gradient(135deg, #6cc3c9 0%, #3fa3ad 100%)', color: d.state === 'saving' ? '#8a8278' : '#0a0908' }}>
                        {d.state === 'saving' ? 'Saving…' : 'Confirm'}
                      </button>
                      <button onClick={() => setDraft(i, d.id, { state: 'dismissed', note: '' })} disabled={d.state === 'saving'}
                        className="px-4 rounded-xl text-sm"
                        style={{ minHeight: 44, background: 'rgba(255,255,255,0.06)', color: '#8a8278' }}>
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}

          {busy && (
            <div className="flex items-center gap-2 text-sm" style={{ color: '#8a8278' }} role="status">
              <Loader2 size={14} className="animate-spin" />Working on it…
            </div>
          )}
          {error && (
            <div className="px-4 py-3 rounded-xl text-sm" role="alert"
              style={{ background: 'rgba(196,124,90,0.15)', border: '1px solid rgba(196,124,90,0.3)', color: '#c47c5a' }}>
              {error}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="px-4 pt-2 pb-4 flex-shrink-0" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          {images.length > 0 && (
            <div className="flex gap-2 mb-2">
              {images.map(im => (
                <div key={im.preview} className="relative">
                  <img src={im.preview} alt="Screenshot to send" className="h-14 rounded-lg" />
                  <button onClick={() => setImages(prev => prev.filter(x => x !== im))} aria-label="Remove screenshot"
                    className="absolute -top-2 -right-2 w-6 h-6 rounded-full flex items-center justify-center"
                    style={{ background: '#3d3830' }}><X size={12} style={{ color: '#d4cfc8' }} /></button>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
            <button onClick={() => fileRef.current?.click()} disabled={images.length >= MAX_IMAGES} aria-label="Attach a screenshot"
              title={images.length >= MAX_IMAGES ? `At most ${MAX_IMAGES} screenshots` : 'Attach a screenshot'}
              className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0"
              style={{ background: 'rgba(255,255,255,0.06)', opacity: images.length >= MAX_IMAGES ? 0.4 : 1 }}>
              <Paperclip size={18} style={{ color: '#8a8278' }} />
            </button>
            <textarea value={input} rows={1} placeholder="Message or paste a screenshot"
              onChange={e => setInput(e.target.value)}
              onPaste={e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); addFiles(f) } }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
              className="flex-1 rounded-2xl px-4 py-3 text-sm outline-none resize-none"
              style={{ background: 'rgba(255,255,255,0.05)', color: '#d4cfc8', maxHeight: 120, minHeight: 44, lineHeight: '1.25rem' }} />
            <button onClick={() => send()} disabled={busy || !input.trim()} aria-label="Send"
              title={!input.trim() ? 'Type something to send' : undefined}
              className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0"
              style={{ background: busy || !input.trim() ? '#3d3830' : 'linear-gradient(135deg, #6cc3c9 0%, #3fa3ad 100%)' }}>
              <Send size={16} color={busy || !input.trim() ? '#8a8278' : '#0a0908'} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
