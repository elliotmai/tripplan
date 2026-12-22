import { useState, useEffect } from 'react'
import { WHATS_NEW } from '../config/whatsNew'
import { useAuth } from '../contexts/useAuth'
import Sheet from '../ui/Sheet'
import { Button } from '../ui/Fields'

const STORAGE_KEY = 'tripplan.whatsNewSeen'

// Compare versions like "2026.07.26" and "2026.07.26.2" numerically per segment,
// so same-day increments (.1, .2, … .10) order correctly.
function cmpVersion(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x - y;
  }
  return 0;
}

// True when the app runs inside a frame — Hive shows every app in an iframe
// and has its own What's New. Reading window.top can throw when the parent is
// cross-origin; that is a frame too.
function isEmbedded() {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}


// Read the changelog once on first render and return every entry newer than what
// this device last saw. First visit (no stored value) shows only the newest entry.
function unseenEntries() {
  const latest = WHATS_NEW[0]
  if (!latest) return []
  let seen = null
  try {
    seen = localStorage.getItem(STORAGE_KEY)
  } catch {
    seen = null
  }
  // Versions are zero-padded YYYY.MM.DD, so string comparison orders them.
  return seen == null ? [latest] : WHATS_NEW.filter((e) => cmpVersion(e.version, seen) > 0)
}

/**
 * Accumulating "What's New" popup. The next time a person opens the app after one
 * or more updates, it shows EVERY changelog entry newer than what this device has
 * already seen — combined into a single popup — then remembers the latest version
 * locally so nothing repeats until the next update.
 *
 * First visit on a device shows only the newest entry (not the whole history);
 * a returning device that missed several releases sees them all stacked together.
 */
export default function WhatsNew() {
  const latest = WHATS_NEW[0]
  const [unseen] = useState(unseenEntries)
  // Inside Hive, never show it; Hive shows its own What's New.
  const [entries, setEntries] = useState(() => (isEmbedded() ? [] : unseen))

  // Record "seen" as soon as it is shown, not only on dismiss: Hive remounts
  // the app on every open and people go home without tapping close, so a
  // dismiss-only write let the same update pop up every time.
  useEffect(() => {
    if (!unseen.length || !latest) return
    try {
      localStorage.setItem(STORAGE_KEY, latest.version)
    } catch {
      /* ignore storage failures */
    }
  }, [unseen, latest])
  const { user } = useAuth()
  const newAccount = user?.intro_seen === false

  // A brand-new account gets the WelcomeTour instead. Stay hidden for the rest
  // of this session (so it doesn't pop up right after the tour) and mark the
  // current changelog as seen.
  const [suppressed, setSuppressed] = useState(false)
  if (newAccount && !suppressed) setSuppressed(true)
  useEffect(() => {
    if (!suppressed || !latest) return
    try { localStorage.setItem(STORAGE_KEY, latest.version) } catch { /* ignore */ }
  }, [suppressed, latest])

  function dismiss() {
    try {
      localStorage.setItem(STORAGE_KEY, latest.version)
    } catch {
      /* ignore storage failures */
    }
    setEntries([])
  }

  if (!entries.length || !latest || suppressed) return null

  const stacked = entries.length > 1

  return (
    <Sheet title="What’s new" subtitle={!stacked && latest.date ? latest.date : undefined} onClose={dismiss}>
      {entries.map(entry => (
        <div key={entry.version}>
          {stacked && entry.date && <p className="hx-sh hx-sm" style={{ margin: '18px 0 0' }}>{entry.date}</p>}
          {entry.items.map((item, i) => (
            <div key={i} className="hx-newsItem"><span style={{ color: 'var(--ink)' }}>{item}</span></div>
          ))}
        </div>
      ))}
      <div className="hx-acts">
        <Button size="big" onClick={dismiss} data-focus>Got it</Button>
      </div>
    </Sheet>
  )
}
