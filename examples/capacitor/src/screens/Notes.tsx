import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { client } from '../lib/client'
import { Panel, ErrorLine, Spinner, friendly } from '../components/Panel'

interface Note { id: number | string; title: string; body?: string | null; createdAt?: string }

export function Notes() {
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      const res = await client.fetch('/api/notes?sort=-createdAt&limit=50')
      if (!res.ok) throw new Error(`Could not load notes (${res.status})`)
      const json = (await res.json()) as { docs: Note[] }
      setNotes(json.docs)
    } catch (e) {
      setError(friendly(e, 'Could not load notes'))
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    setError(null)
    try {
      const res = await client.fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), body: body.trim() || undefined }),
      })
      if (!res.ok) throw new Error(`Could not save note (${res.status})`)
      setTitle('')
      setBody('')
      await load()
    } catch (err) {
      setError(friendly(err, 'Could not save note'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4 max-w-xl mx-auto">
      <Panel title="New note">
        <form onSubmit={create} className="p-4 grid gap-3">
          <input className="input w-full" placeholder="Title" aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
          <textarea className="textarea w-full min-h-20 text-base" placeholder="Body (optional)" aria-label="Body" value={body} onChange={(e) => setBody(e.target.value)} />
          <button className="btn btn-primary" type="submit" disabled={busy || !title.trim()}><Plus size={18} aria-hidden /> {busy ? 'Saving' : 'Add note'}</button>
        </form>
      </Panel>

      {error && <ErrorLine onRetry={() => void load()}>{error}</ErrorLine>}

      <Panel
        title="Your notes"
        right={<button className="tap btn btn-ghost btn-sm !px-2" onClick={() => void load()} aria-label="Reload notes"><RefreshCw size={16} aria-hidden /></button>}
      >
        {notes === null && !error ? (
          <Spinner label="Loading from /api/notes" />
        ) : notes && notes.length === 0 ? (
          <p className="p-4 text-sm" style={{ color: 'var(--mute)' }}>No notes yet. Add one above; only you can read it.</p>
        ) : (
          <ul>
            {notes?.map((n) => (
              <li key={n.id} className="px-4 py-3 border-b last:border-b-0" style={{ borderColor: 'var(--hair)' }}>
                <div className="font-medium">{n.title}</div>
                {n.body && <p className="text-sm mt-0.5" style={{ color: 'var(--mute)' }}>{n.body}</p>}
                {n.createdAt && <div className="label mt-2 !text-xs">{new Date(n.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
