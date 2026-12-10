import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { client } from '../lib/client'
import { useAuth } from '../lib/auth'
import { useTheme } from '../lib/theme'
import { Button, ErrorLine, Label, Panel, Screen, Spinner, T, friendly } from '../components/ui'

/** One entry of GET /api/users/mobile/sessions. */
interface Session {
  id: string
  label?: string
  platform?: string
  deviceModel?: string
  osVersion?: string
  createdAt?: string
  refreshedAt?: string
  current?: boolean
}

const PLATFORM_NAMES: Record<string, string> = { ios: 'iOS', android: 'Android', web: 'Web' }

function osText(s: Session) {
  const name = s.platform ? (PLATFORM_NAMES[s.platform] ?? s.platform) : undefined
  return [name, s.platform === 'web' ? undefined : s.osVersion].filter(Boolean).join(' ')
}

function ago(iso?: string) {
  if (!iso) return 'n/a'
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

export function Devices() {
  const { state } = useAuth()
  const { colors } = useTheme()
  const [rows, setRows] = useState<Session[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [revoking, setRevoking] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setRows((await client.sessions()) as Session[])
    } catch (e) {
      setError(friendly(e, 'Could not load devices'))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function revoke(id: string) {
    setRevoking(id)
    setError(null)
    try {
      await client.revokeSession(id)
      await load()
    } catch (e) {
      setError(friendly(e, 'Could not revoke device'))
    } finally {
      setRevoking(null)
    }
  }

  return (
    <Screen>
      <T mute>Every device signed in to your account. Revoking one signs it out on its next request.</T>
      {error && <ErrorLine onRetry={() => void load()}>{error}</ErrorLine>}
      <Panel title="Your devices" right={<Button kind="link" title="Reload" onPress={() => void load()} />}>
        {rows === null && !error ? (
          <Spinner label="Loading sessions" />
        ) : (
          rows?.map((s) => {
            const current = s.current || String(s.id) === state.sid
            const name = s.label || s.deviceModel || 'Unknown device'
            return (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderBottomWidth: 1, borderColor: colors.line }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <T style={{ fontWeight: '600' }}>{name}</T>
                  <Label>{[osText(s), `active ${ago(s.refreshedAt ?? s.createdAt)}`].filter(Boolean).join(' / ')}</Label>
                  {current && <Label style={{ color: colors.ok }}>This device</Label>}
                </View>
                {!current && <Button testID={`revoke-${s.id}`} kind="outline" title="Revoke" disabled={revoking === s.id} onPress={() => void revoke(String(s.id))} />}
              </View>
            )
          })
        )}
      </Panel>
    </Screen>
  )
}
