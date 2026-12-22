import { useState, useEffect, useReducer } from 'react'
import {
  collection, query, where, getDocs, addDoc, updateDoc, deleteDoc, doc,
  serverTimestamp,
} from '../lib/store'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { Plus, ArrowSquareOut, Trash, PencilSimple, Check, Images, GoogleLogo, Cloud, Package, Camera, FolderSimple } from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import { TextField } from '../ui/Fields'
import { useToast } from '../ui/useToast'

const ALBUM_SERVICES = [
  { label: 'Google Photos', Icon: GoogleLogo, detect: u => u.includes('photos.google') || u.includes('goo.gl') },
  { label: 'iCloud',        Icon: Cloud,      detect: u => u.includes('icloud.com') },
  { label: 'Dropbox',       Icon: Package,    detect: u => u.includes('dropbox.com') },
  { label: 'Flickr',        Icon: Camera,     detect: u => u.includes('flickr.com') },
  { label: 'Album',         Icon: FolderSimple, detect: () => false },
]
const detectService = url => ALBUM_SERVICES.find(s => s.detect(url)) || ALBUM_SERVICES[ALBUM_SERVICES.length - 1]

const BLANK_FORM = { title: '', url: '', description: '' }

export default function PhotosTab({ tripId }) {
  const { user } = useAuth()
  const toast = useToast()
  const [albums, setAlbums] = useState(null)       // null = loading, 'error' on failure
  const [sheet, setSheet] = useState(null)         // null | { id?: string }
  const [form, setForm] = useState(BLANK_FORM)
  const [saving, setSaving] = useState(false)
  const [version, reloadAlbums] = useReducer(v => v + 1, 0)

  useEffect(() => {
    let off = false
    getDocs(query(collection(db, 'photo_albums'), where('trip_id', '==', tripId))).then(snap => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      list.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0))
      if (!off) setAlbums(list)
    }).catch(() => { if (!off) setAlbums('error') })
    return () => { off = true }
  }, [tripId, version])

  function openNew() { setForm(BLANK_FORM); setSheet({}) }
  function openEdit(a) { setForm({ title: a.title || '', url: a.url || '', description: a.description || '' }); setSheet({ id: a.id }) }

  const urlErr = form.url && !/^https?:\/\/\S+\.\S+/i.test(form.url.trim()) ? 'Paste the full link, starting with https://' : ''
  const why = !form.url.trim() ? 'Paste the album link to save it.' : urlErr

  async function save(e) {
    e.preventDefault()
    if (why || saving) return
    setSaving(true)
    try {
      if (sheet.id) {
        await updateDoc(doc(db, 'photo_albums', sheet.id), {
          title: form.title || 'Untitled album', url: form.url.trim(), description: form.description, updated_at: serverTimestamp(),
        })
        toast('Album saved')
      } else {
        await addDoc(collection(db, 'photo_albums'), {
          trip_id: tripId, title: form.title || 'Untitled album',
          url: form.url.trim(), description: form.description, added_by: user.id, created_at: serverTimestamp(),
        })
        toast('Album added')
      }
      setSheet(null); reloadAlbums()
    } catch (err) {
      console.error(err)
      toast('That did not save. Check your connection and try again.')
    }
    setSaving(false)
  }

  async function deleteAlbum(a) {
    try {
      await deleteDoc(doc(db, 'photo_albums', a.id))
      reloadAlbums()
      const { id: _id, ...data } = a
      toast(`${a.title || 'Album'} removed`, {
        undo: async () => { await addDoc(collection(db, 'photo_albums'), data); reloadAlbums(); toast('Brought back') },
      })
    } catch { toast('That did not delete. Try again.') }
  }

  const detected = form.url ? detectService(form.url) : null

  return (
    <div>
      <div className="hx-sectHead">
        <h2>Albums</h2>
        <button type="button" className="hx-btn hx-pri hx-sm" onClick={openNew}><Plus className="hx-ic hx-s" weight="bold" />Add album link</button>
      </div>
      <p className="hx-honest" style={{ marginTop: 6 }}>Wander links to your shared albums. Photos stay where they are.</p>

      {albums === null && <div className="hx-skel" style={{ height: 96, marginTop: 14 }} />}
      {albums === 'error' && (
        <div className="hx-empty" style={{ padding: '28px 8px' }}>
          <h2>We couldn't load the albums</h2>
          <p>Check your connection and try again.</p>
          <button type="button" className="hx-btn hx-pri" onClick={() => { setAlbums(null); reloadAlbums() }}>Try again</button>
        </div>
      )}
      {Array.isArray(albums) && albums.length === 0 && (
        <div className="hx-empty" style={{ padding: '36px 8px' }}>
          <Images className="hx-ic" weight="bold" style={{ width: 44, height: 44, margin: '0 auto 12px', color: 'var(--gold)' }} />
          <h2>No albums yet</h2>
          <p>Link Google Photos, iCloud, or any shared album so everyone finds the pictures in one place.</p>
          <button type="button" className="hx-btn hx-pri" onClick={openNew}><Plus className="hx-ic" weight="bold" />Add album link</button>
        </div>
      )}
      {Array.isArray(albums) && albums.map(album => {
        const service = detectService(album.url || '')
        const mine = album.added_by === user.id
        return (
          <div key={album.id} className="hx-album">
            <a href={album.url} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', gap: 14, alignItems: 'center', flex: 1, minWidth: 0 }}
              aria-label={`Open ${album.title || 'album'} in ${service.label}`}>
              <span className="hx-thumb"><service.Icon className="hx-ic" weight="bold" /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <b>{album.title}</b>
                <span>{service.label}{album.description ? ` · ${album.description}` : ''}</span>
              </span>
              <ArrowSquareOut className="hx-ic hx-s" weight="bold" style={{ color: 'var(--gold)' }} />
            </a>
            {mine && (
              <span style={{ display: 'flex', gap: 2 }}>
                <button type="button" className="hx-nb" onClick={() => openEdit(album)} aria-label={`Edit ${album.title}`}><PencilSimple className="hx-ic hx-s" weight="bold" /></button>
                <button type="button" className="hx-nb" onClick={() => deleteAlbum(album)} aria-label={`Delete ${album.title}`} style={{ color: 'var(--ember)' }}><Trash className="hx-ic hx-s" weight="bold" /></button>
              </span>
            )}
          </div>
        )
      })}

      {sheet && (
        <Sheet title={sheet.id ? 'Edit album' : 'Add an album link'} onClose={() => setSheet(null)}>
          <form onSubmit={save} noValidate>
            <TextField label="Album link" type="url" value={form.url} onChange={e => setForm({ ...form, url: e.target.value })}
              placeholder="https://photos.google.com/share/…" data-focus autoComplete="off" error={urlErr} />
            {detected && !urlErr && (
              <p className="hx-okmsg"><detected.Icon className="hx-ic hx-s" weight="bold" style={{ display: 'inline', verticalAlign: '-4px', marginRight: 6 }} />Detected: {detected.label}</p>
            )}
            <TextField label="Title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Day 1: Arrival" autoComplete="off" />
            <TextField label="Description" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Optional note" autoComplete="off" />
            <div className="hx-acts">
              <button type="submit" className="hx-btn hx-pri" disabled={!!why || saving}>
                <Check className="hx-ic" weight="bold" />{saving ? 'Saving…' : sheet.id ? 'Save changes' : 'Add album'}
              </button>
              <button type="button" className="hx-btn hx-sec" onClick={() => setSheet(null)}>Cancel</button>
            </div>
            {why && <p className="hx-why" role="status">{why}</p>}
          </form>
        </Sheet>
      )}
    </div>
  )
}
