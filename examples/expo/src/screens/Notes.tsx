import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { client } from '../lib/client'
import { useTheme } from '../lib/theme'
import { Button, ErrorLine, Input, Label, Panel, Screen, Spinner, T, friendly } from '../components/ui'

interface Note {
  id: number | string
  title: string
  body?: string | null
  createdAt?: string
}

export function Notes() {
  const { colors } = useTheme()
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      // client.fetch adds the Bearer token and refreshes it when needed.
      const res = await client.fetch('/api/notes?sort=-createdAt&limit=50')
      if (!res.ok) throw new Error(`Could not load notes (${res.status})`)
      const json = (await res.json()) as { docs: Note[] }
      setNotes(json.docs)
    } catch (e) {
      setError(friendly(e, 'Could not load notes'))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function create() {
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
    } catch (e) {
      setError(friendly(e, 'Could not save note'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <Panel title="New note">
        <View style={{ padding: 12, gap: 10 }}>
          <Input testID="note-title" accessibilityLabel="Title" placeholder="Title" value={title} onChangeText={setTitle} maxLength={120} />
          <Input testID="note-body" accessibilityLabel="Body" placeholder="Body (optional)" value={body} onChangeText={setBody} multiline style={{ minHeight: 72, textAlignVertical: 'top' }} />
          <Button testID="add-note" title={busy ? 'Saving' : 'Add note'} disabled={busy || !title.trim()} onPress={() => void create()} />
        </View>
      </Panel>

      {error && <ErrorLine onRetry={() => void load()}>{error}</ErrorLine>}

      <Panel title="Your notes" right={<Button testID="reload-notes" kind="link" title="Reload" onPress={() => void load()} />}>
        {notes === null && !error ? (
          <Spinner label="Loading from /api/notes" />
        ) : notes?.length === 0 ? (
          <T mute style={{ padding: 14 }}>No notes yet. Add one above; only you can read it.</T>
        ) : (
          notes?.map((n) => (
            <View key={n.id} style={{ padding: 14, gap: 4, borderBottomWidth: 1, borderColor: colors.line }}>
              <T style={{ fontWeight: '600' }}>{n.title}</T>
              {!!n.body && <T mute>{n.body}</T>}
              {!!n.createdAt && <Label>{new Date(n.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Label>}
            </View>
          ))
        )}
      </Panel>
    </Screen>
  )
}
