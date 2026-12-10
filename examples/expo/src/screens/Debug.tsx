import { useState } from 'react'
import { View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { client } from '../lib/client'
import { useAuth, type LogEntry } from '../lib/auth'
import { useNow } from '../lib/clock'
import { useTheme } from '../lib/theme'
import { ScenarioGuide, noteBurst, noteTokenCopied } from '../features/ScenarioGuide'
import { Button, ErrorLine, Label, Panel, Screen, T } from '../components/ui'

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour12: false })

function logText(e: LogEntry) {
  switch (e.kind) {
    case 'signedIn': return 'Signed in'
    case 'refreshed': return `Refreshed (${e.trigger})`
    case 'signedOut': return `Signed out: ${e.detail}`
    case 'refreshError': return `Refresh error: ${e.detail}`
  }
}

export function Debug() {
  const { issued, log, refreshCount } = useAuth()
  const { colors } = useTheme()
  const now = useNow()
  const live = client.getState()
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'refresh' | 'parallel' | null>(null)
  const [burst, setBurst] = useState<{ statuses: number[]; refreshes: number; ms: number } | null>(null)

  async function copyToken() {
    setError(null)
    try {
      const token = await client.debugGetRefreshToken()
      if (!token) throw new Error('No refresh token stored')
      await Clipboard.setStringAsync(token)
      setCopied(true)
      noteTokenCopied()
      setTimeout(() => setCopied(false), 1800)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not copy refresh token')
    }
  }

  async function forceRefresh() {
    setBusy('refresh')
    setError(null)
    try {
      await client.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Refresh failed')
    } finally {
      setBusy(null)
    }
  }

  async function fireParallel() {
    setBusy('parallel')
    setError(null)
    setBurst(null)
    let refreshes = 0
    const off = client.on((e) => {
      if (e.type === 'refreshed') refreshes++
    })
    const start = Date.now()
    try {
      const results = await Promise.all(Array.from({ length: 5 }, () => client.fetch('/api/notes?limit=1')))
      const result = { statuses: results.map((r) => r.status), refreshes, ms: Date.now() - start }
      setBurst(result)
      noteBurst(result)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Parallel requests failed')
    } finally {
      off()
      setBusy(null)
    }
  }

  const secondsLeft = live.exp ? Math.max(0, live.exp - now / 1000) : 0
  const fraction = issued ? Math.min(1, (secondsLeft * 1000) / issued.ttl) : 0
  const low = secondsLeft <= Math.min(15, (issued?.ttl ?? 60000) / 4000)

  return (
    <Screen>
      <Panel title="Access token" right={<Label>{live.refreshing ? 'Refreshing' : 'Idle'}</Label>}>
        <View style={{ padding: 14, gap: 10 }}>
          <T style={{ fontSize: 36, fontWeight: '700', textAlign: 'center', color: low ? colors.primary : colors.ok, fontVariant: ['tabular-nums'] }}>
            {live.exp ? secondsLeft.toFixed(1) : '--'}
          </T>
          <Label style={{ textAlign: 'center' }}>seconds left</Label>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' }}>
            <View style={{ height: 8, width: `${fraction * 100}%`, backgroundColor: low ? colors.primary : colors.ok }} />
          </View>
          <T mute>Lifetime {issued ? Math.round(issued.ttl / 1000) : '--'}s / Refreshes {refreshCount}</T>
          <Label>Session id</Label>
          <T testID="sid">{live.sid ?? 'none'}</T>
        </View>
      </Panel>

      {error && <ErrorLine>{error}</ErrorLine>}

      <Panel title="Controls">
        <View style={{ padding: 12, gap: 10 }}>
          <Button testID="force-refresh" title="Force refresh" disabled={busy !== null} onPress={() => void forceRefresh()} />
          <Button testID="copy-token" kind="outline" title={copied ? 'Copied' : 'Copy refresh token'} onPress={() => void copyToken()} />
          <Button testID="fire-parallel" kind="outline" title={busy === 'parallel' ? 'Firing' : 'Fire 5 parallel requests'} disabled={busy !== null} onPress={() => void fireParallel()} />
          {burst && (
            <View style={{ gap: 4 }}>
              <T testID="burst-result" style={{ fontWeight: '700', color: burst.refreshes <= 1 ? colors.ok : colors.error }}>
                Refreshes during burst: {burst.refreshes}
              </T>
              <T mute style={{ fontSize: 13 }}>status {burst.statuses.join(' ')} / {burst.ms} ms</T>
              <T mute style={{ fontSize: 13 }}>Five calls, at most one refresh: they share a single flight. Zero is normal while the token is fresh; let the countdown run low to see one.</T>
            </View>
          )}
        </View>
      </Panel>

      <ScenarioGuide />

      <Panel title="Refresh log" right={<Label>{log.length} events</Label>}>
        {log.length === 0 ? (
          <T mute style={{ padding: 14 }}>No events yet.</T>
        ) : (
          log.map((e) => (
            <View key={e.id} style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
              <T mute style={{ fontSize: 13, fontVariant: ['tabular-nums'] }}>{time(e.at)}</T>
              <T style={{ fontSize: 13, flex: 1 }}>{logText(e)}</T>
            </View>
          ))
        )}
      </Panel>
    </Screen>
  )
}
