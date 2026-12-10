import { View } from 'react-native'
import { useAuth } from '../lib/auth'
import { Brand, Button, Label, Panel, T } from '../components/ui'

export function SessionEnded() {
  const { endedReason, clearEnded } = useAuth()
  const rejected = endedReason === 'refresh-rejected'
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 20, gap: 24 }}>
      <Brand />
      <Panel title="Session">
        <View style={{ padding: 16, gap: 12 }}>
          <T style={{ fontSize: 22, fontWeight: '700' }}>Your session ended</T>
          <T mute>
            {rejected
              ? 'The server no longer accepts the refresh token from this device. Either an admin revoked the session, or an older token was replayed and the whole session was shut down as a safety measure.'
              : 'The server rejected this device. Sign in again to continue.'}
          </T>
          <Label>Reason</Label>
          <T mute>{rejected ? 'Refresh rejected (revoked or reused)' : endedReason}</T>
          <Button testID="sign-in-again" title="Sign in again" onPress={clearEnded} />
        </View>
      </Panel>
    </View>
  )
}
