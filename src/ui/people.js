// Stable color per person, always paired with initials so color is never the only cue.
const PALETTE = ['#D9B65A', '#F3ECDB', '#D58BA0', '#9DB88A', '#8FB3C9', '#C9A27E', '#B79AD1']
export function personColor(id = '') {
  let h = 0
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 997
  return PALETTE[h % PALETTE.length]
}
export const initialOf = name => (name || '?').trim()[0]?.toUpperCase() || '?'
