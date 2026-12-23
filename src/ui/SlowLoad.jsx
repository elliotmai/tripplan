import { useEffect, useState } from 'react'
import { Button } from './Fields'

/** How long a screen may load before it says so and offers a way out. */
const SLOW_MS = 12000

/** Under a full-screen loader: a stalled connection must not leave anyone stuck on it. */
export function SlowLoad() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [])
  if (!slow) return null
  return (
    <div className="hx-slow" role="alert">
      <p>This is taking longer than usual. Check your connection, then try again.</p>
      <Button onClick={() => window.location.reload()}>Try again</Button>
    </div>
  )
}
