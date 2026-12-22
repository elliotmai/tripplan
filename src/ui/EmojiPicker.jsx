import { useState } from 'react'

const EMOJI_CATEGORIES = [
  { label: 'Travel', emojis: ['✈️', '🚂', '🚢', '🚁', '🛸', '🚡', '🛺', '🚤', '⛵', '🛥️', '🚀', '🛩️', '🚃', '🚌', '🚎', '🏎️', '🚓', '🚑', '🚒', '🚐', '🛻', '🚚', '🚛', '🚜', '🏍️', '🛵', '🚲', '🛴', '🛹', '🛼'] },
  { label: 'Places', emojis: ['🏝️', '🗻', '🌆', '🏔️', '🏖️', '🌍', '🗼', '🎡', '🏕️', '🌋', '🏜️', '🏛️', '🗽', '🗿', '🏯', '🏰', '🎠', '🎢', '🎪', '⛩️', '🕌', '🛕', '⛪', '🕍', '🏟️', '🏗️', '🌃', '🌉', '🌁', '🌄'] },
  { label: 'Nature', emojis: ['🌸', '🌺', '🌻', '🌹', '🌷', '🍀', '🌿', '🍃', '🌴', '🌵', '🌾', '🍄', '🌊', '🌈', '⛄', '🌙', '☀️', '⭐', '🌤️', '⛅', '🌦️', '🌧️', '⛈️', '🌩️', '❄️', '🌬️', '🌀', '🌪️', '🔥', '💧'] },
  { label: 'Food', emojis: ['🍜', '🍣', '🥂', '🍕', '🍔', '🌮', '🍱', '🍛', '🥘', '🍲', '🫕', '🥗', '🍤', '🦞', '🦀', '🥩', '🍗', '🥓', '🥚', '🧀', '🥞', '🧇', '🥯', '🍞', '🥐', '🥖', '🧆', '🥙', '🌯', '🫔'] },
  { label: 'Activities', emojis: ['🎿', '🤿', '🧗', '🛶', '🏄', '🚵', '🪂', '🏊', '🧘', '🤸', '🏋️', '⛷️', '🛷', '🏇', '🚣', '🧜', '🏌️', '🤾', '🏸', '🎾', '⛳', '🎣', '🤺', '🥊', '🥋', '🎽', '🛹', '🤼', '🤽', '🏆'] },
  { label: 'Objects', emojis: ['📸', '🎭', '🎨', '🎪', '🎬', '🎤', '🎧', '🎼', '🎹', '🥁', '🎸', '🎺', '🎻', '🪕', '📷', '🔭', '🔬', '💎', '👑', '🗺️', '🧭', '⌚', '💼', '🎒', '👜', '🧳', '☂️', '🌂', '🎁', '🏮'] },
]

// Cover emoji: pick a group, tap one, or paste any emoji.
export default function EmojiPicker({ value, onChange }) {
  const [cat, setCat] = useState(0)
  const [custom, setCustom] = useState('')
  function handleCustom(val) {
    setCustom(val)
    const match = val.match(/\p{Emoji_Presentation}|\p{Extended_Pictographic}/u)
    if (match) { onChange(match[0]); setCustom(match[0]) }
  }
  return (
    <div className="hx-fld">
      <span className="hx-lbl">Cover emoji</span>
      <div className="hx-chips" role="tablist" aria-label="Emoji groups">
        {EMOJI_CATEGORIES.map((c, i) => (
          <button type="button" key={c.label} role="tab" aria-selected={cat === i} aria-pressed={cat === i} onClick={() => setCat(i)}>{c.label}</button>
        ))}
      </div>
      <div className="hx-chips" style={{ gap: 6 }}>
        {EMOJI_CATEGORIES[cat].emojis.map(em => (
          <button type="button" key={em} aria-pressed={value === em} aria-label={`Use ${em}`} onClick={() => onChange(em)}
            style={{ minWidth: 48, padding: 0, justifyContent: 'center', fontSize: 24 }}>{em}</button>
        ))}
      </div>
      <input value={custom} onChange={e => handleCustom(e.target.value)} placeholder="Or paste any emoji" aria-label="Custom emoji" style={{ marginTop: 10 }} />
    </div>
  )
}
