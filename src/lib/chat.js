import { supabase, HIVE_ORIGIN } from './supabase'

// The trip assistant lives in Hive (it holds the Claude key and the tools that
// act as you). Wander sends it your words and screenshots and shows back the
// drafts it makes; nothing is saved until you confirm a draft here.

const HIVE_DEV = 'https://dev--fridge-board-7u23.netlify.app'
const onBranchDeploy = typeof window !== 'undefined' && /^(dev|sandbox)--/.test(window.location.hostname)
const HIVE = onBranchDeploy ? HIVE_DEV : HIVE_ORIGIN

async function hive(path, body) {
  const { data } = await supabase.auth.getSession()
  const res = await fetch(`${HIVE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token}` },
    body: JSON.stringify(body),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error || 'The assistant is unavailable right now.')
  return out
}

/** messages: [{ role, content }], images: [{ media_type, data }] → { reply, drafts: [{ id, summary }] } */
export const askAssistant = (messages, images = []) => hive('/api/wander/chat', { messages, images })

/** Save a draft the person confirmed → { ok, text } */
export const confirmDraft = draftId => hive('/api/wander/chat/confirm', { draft_id: draftId })

const MAX_SIDE = 1600

/** A picked or pasted image as a smaller JPEG: { media_type, data (base64), preview (object URL) }. */
export async function prepareImage(file) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  const data = await new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1])
    r.onerror = () => reject(new Error('Couldn’t read that image.'))
    r.readAsDataURL(blob)
  })
  return { media_type: 'image/jpeg', data, preview: URL.createObjectURL(blob) }
}
