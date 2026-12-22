import { useEffect, useRef } from 'react'
import { DIAL_ICONS } from './dialIcons'
import { isMine } from '../../lib/plan'

const TAU = Math.PI * 2
const ang = h => ((h - 12) / 24) * TAU - Math.PI / 2
const paths = {}
const glyph = type => paths[type] || (paths[type] = new Path2D(DIAL_ICONS[type] || DIAL_ICONS.activity))

// The day as a 24-hour dial, noon at the top. Mine and open events are gold arcs,
// other people's are thin outlines, the next one glows, free time is a dashed "+".
export default function Dial({ items, next, free, meId, observer, isToday, hour12, onPick, onFree, label }) {
  const ref = useRef(null)
  const state = useRef({})
  const geo = useRef({ hits: [], raf: 0, W: 0, dpr: 1 })

  useEffect(() => { state.current = { items, next, free, meId, observer, isToday, hour12, onPick, onFree } })

  useEffect(() => {
    const c = ref.current
    if (!c) return undefined
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const g = geo.current

    function setup() {
      const W = c.clientWidth || 300
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      c.width = c.height = Math.round(W * dpr)
      g.W = W; g.dpr = dpr
    }

    function frame(ts) {
      g.raf = 0
      if (!g.W) return
      const { items, next, free, meId, observer, isToday, hour12 } = state.current
      const { W, dpr } = g
      const ctx = c.getContext('2d')
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, W)
      ctx.font = `600 ${Math.max(12, W * 0.037)}px "Hanken Grotesk Variable","Hanken Grotesk",sans-serif`
      const lab = hour12 ? [[12, '12 pm'], [18, '6 pm'], [0, '12 am'], [6, '6 am']] : [[12, '12:00'], [18, '18:00'], [0, '00:00'], [6, '06:00']]
      // The side labels sit outside the ring, so the ring gives way when the dial is small.
      const sideW = Math.max(ctx.measureText(lab[1][1]).width, ctx.measureText(lab[3][1]).width)
      const cx = W / 2, R = Math.min(W * 0.405, W / 2 - sideW - 7), th = W * 0.115, rm = R - th / 2
      const pulse = reduced ? 1 : 0.5 + 0.5 * Math.sin(ts / 380)
      const hits = []

      ctx.lineWidth = th
      ctx.strokeStyle = 'rgba(217,182,90,.10)'
      ctx.beginPath(); ctx.arc(cx, cx, rm, 0, TAU); ctx.stroke()

      ctx.fillStyle = '#B9AE95'
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      lab.forEach(([h, l]) => { const a = ang(h), r = R + (h % 12 ? sideW / 2 + 5 : W * 0.055); ctx.fillText(l, cx + Math.cos(a) * r, cx + Math.sin(a) * r) })

      const grad = ctx.createLinearGradient(0, 0, W, W)
      grad.addColorStop(0, '#F6E8BC'); grad.addColorStop(0.4, '#D9B65A'); grad.addColorStop(0.7, '#A47C2B'); grad.addColorStop(1, '#E9D08A')

      free.forEach(w => {
        ctx.save(); ctx.setLineDash([3, 7]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(243,226,174,.55)'; ctx.lineCap = 'round'
        ctx.beginPath(); ctx.arc(cx, cx, rm, ang(w.s) + 0.03, ang(w.e) - 0.03); ctx.stroke(); ctx.restore()
        const am = ang((w.s + w.e) / 2), px = cx + Math.cos(am) * rm, py = cx + Math.sin(am) * rm
        ctx.strokeStyle = '#F3E2AE'; ctx.lineWidth = 2.5; ctx.beginPath()
        ctx.moveTo(px - 6, py); ctx.lineTo(px + 6, py); ctx.moveTo(px, py - 6); ctx.lineTo(px, py + 6); ctx.stroke()
        hits.push({ k: 'free', w, a0: ang(w.s), a1: ang(w.e) })
      })

      const arcs = items.filter(i => i.k === 'ev' && i.s != null && i.type !== 'note')
      const lanes = new Map()
      arcs.forEach((e, i) => { let lane = 0; for (let j = 0; j < i; j++) { const o = arcs[j]; if (o.s < e.eArc && e.s < o.eArc && lanes.get(o) === lane) lane++ } lanes.set(e, lane) })
      arcs.forEach(e => {
        const two = arcs.some(o => o !== e && o.s < e.eArc && e.s < o.eArc)
        const lt = two ? th / 2 - 1 : th
        const r = two ? rm + (lanes.get(e) ? th / 4 : -th / 4) : rm
        const a0 = ang(e.s), a1 = ang(Math.min(e.eArc, 24))
        const isN = next && next.id === e.id
        const m = isMine(e, meId, observer)
        ctx.lineCap = 'butt'
        if (!m) {
          ctx.lineWidth = lt; ctx.strokeStyle = 'rgba(185,174,149,.12)'; ctx.beginPath(); ctx.arc(cx, cx, r, a0 + 0.012, a1 - 0.012); ctx.stroke()
          ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(185,174,149,.75)'
          ctx.beginPath(); ctx.arc(cx, cx, r + lt / 2 - 0.75, a0 + 0.012, a1 - 0.012); ctx.stroke()
          ctx.beginPath(); ctx.arc(cx, cx, r - lt / 2 + 0.75, a0 + 0.012, a1 - 0.012); ctx.stroke()
        } else if (e.booked === 'needs') {
          ctx.lineWidth = lt; ctx.strokeStyle = 'rgba(240,134,106,.22)'; ctx.beginPath(); ctx.arc(cx, cx, r, a0, a1); ctx.stroke()
          ctx.save(); ctx.setLineDash([5, 5]); ctx.lineWidth = 2.5; ctx.strokeStyle = '#F0866A'; ctx.beginPath(); ctx.arc(cx, cx, r, a0, a1); ctx.stroke(); ctx.restore()
        } else {
          ctx.lineWidth = lt; ctx.strokeStyle = grad; ctx.globalAlpha = isN ? 1 : 0.72
          ctx.beginPath(); ctx.arc(cx, cx, r, a0 + 0.012, a1 - 0.012); ctx.stroke(); ctx.globalAlpha = 1
        }
        if (isN) {
          ctx.save(); ctx.lineWidth = lt + 10; ctx.strokeStyle = `rgba(243,226,174,${0.18 + 0.5 * pulse})`
          ctx.shadowColor = 'rgba(243,226,174,.9)'; ctx.shadowBlur = 14 * pulse
          ctx.beginPath(); ctx.arc(cx, cx, r, a0, a1); ctx.stroke(); ctx.restore()
        }
        if ((a1 - a0) * r > W * 0.1) {
          const am = (a0 + a1) / 2, s = Math.min(lt * 0.62, 22)
          ctx.save(); ctx.translate(cx + Math.cos(am) * r - s / 2, cx + Math.sin(am) * r - s / 2); ctx.scale(s / 256, s / 256)
          ctx.fillStyle = !m ? '#B9AE95' : e.booked === 'needs' ? '#F0866A' : '#1B1304'
          ctx.fill(glyph(e.type)); ctx.restore()
        }
        hits.push({ k: 'ev', item: e, a0, a1, r, lt })
      })

      items.filter(i => i.k !== 'ev' && i.k !== 'out' && i.s != null).forEach(e => {
        const a = ang(e.s), r = R + th * 0.32, x = cx + Math.cos(a) * r, y = cx + Math.sin(a) * r
        const isN = next && next.id === e.id
        if (isN) {
          ctx.save(); ctx.fillStyle = `rgba(243,226,174,${0.2 + 0.4 * pulse})`; ctx.shadowColor = '#F3E2AE'; ctx.shadowBlur = 14 * pulse
          ctx.beginPath(); ctx.arc(x, y, 13, 0, TAU); ctx.fill(); ctx.restore()
        }
        ctx.fillStyle = isN ? '#F3E2AE' : isMine(e, meId, observer) ? '#A47C2B' : '#6F6753'
        ctx.beginPath(); ctx.arc(x, y, isN ? 7 : 5, 0, TAU); ctx.fill()
        hits.push({ k: 'dot', item: e, x, y })
      })

      if (isToday) {
        const d = new Date(); const a = ang(d.getHours() + d.getMinutes() / 60)
        const x0 = cx + Math.cos(a) * (R - th - 6), y0 = cx + Math.sin(a) * (R - th - 6)
        ctx.strokeStyle = '#F3E2AE'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y0)
        ctx.lineTo(cx + Math.cos(a) * (R + 4), cx + Math.sin(a) * (R + 4)); ctx.stroke()
        ctx.fillStyle = '#F3E2AE'; ctx.beginPath(); ctx.arc(x0, y0, 4, 0, TAU); ctx.fill()
      }

      g.hits = hits; g.cx = cx; g.rm = rm; g.th = th
      const animate = !reduced && !document.hidden && next && arcsOrDot(next, items)
      if (animate) g.raf = requestAnimationFrame(frame)
    }

    const arcsOrDot = (n, its) => its.some(i => i.id === n.id)
    const kick = () => { cancelAnimationFrame(g.raf); g.raf = requestAnimationFrame(frame) }
    g.kick = kick
    setup(); kick()
    const ro = new ResizeObserver(() => { setup(); kick() })
    ro.observe(c)
    const vis = () => { if (!document.hidden) kick() }
    document.addEventListener('visibilitychange', vis)
    return () => { cancelAnimationFrame(g.raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis) }
  }, [])

  // Redraw whenever what is shown changes.
  useEffect(() => { geo.current.kick?.() }, [items, next, free, meId, observer, isToday, hour12])

  function hit(x, y) {
    const { hits, cx, rm, th } = geo.current
    if (!cx) return null
    for (const h of hits) if (h.k === 'dot' && Math.hypot(x - h.x, y - h.y) < 20) return h
    const dx = x - cx, dy = y - cx, r = Math.hypot(dx, dy)
    if (Math.abs(r - rm) > th * 0.85) return null
    const a = Math.atan2(dy, dx)
    const inArc = (a0, a1) => { let aa = a; while (aa < a0) aa += TAU; while (aa > a0 + TAU) aa -= TAU; return aa >= a0 && aa <= a1 }
    return hits.find(h => h.k === 'ev' && inArc(h.a0, h.a1)) || hits.find(h => h.k === 'free' && inArc(h.a0, h.a1)) || null
  }
  const rel = e => { const b = ref.current.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }

  return (
    <canvas ref={ref} className="hx-dial" role="img" aria-label={label}
      onClick={e => { const h = hit(...rel(e)); if (!h) return; if (h.k === 'free') state.current.onFree?.(h.w); else state.current.onPick?.(h.item) }}
      onPointerMove={e => { ref.current.style.cursor = hit(...rel(e)) ? 'pointer' : 'default' }} />
  )
}

