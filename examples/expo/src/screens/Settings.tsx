import { useEffect, useState } from 'react'
import { Platform, Switch, View } from 'react-native'
import { client } from '../lib/client'
import { useAuth } from '../lib/auth'
import { API_URL, DEMO_MODE } from '../lib/config'
import { getBiometricPref, setBiometricPref } from '../lib/prefs'
import { useTheme } from '../lib/theme'
import { biometryAvailable } from '../lib/biometric'
import { Button, Label, Panel, Screen, T } from '../components/ui'

export function Settings() {
  const { state } = useAuth()
  const { name, colors, setTheme } = useTheme()
  const [bio, setBio] = useState(getBiometricPref)
  const [bioOk, setBioOk] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const user = state.user as { email?: string } | null

  useEffect(() => {
    void biometryAvailable().then(setBioOk)
  }, [])

  async function signOut(allSessions: boolean) {
    setBusy(true)
    // Revokes the session on the server and clears secure storage; the app then shows Sign in.
    await client.logout({ allSessions })
  }

  return (
    <Screen>
      <Panel title="Account">
        <View style={{ padding: 14, gap: 6 }}>
          <Label>Signed in as</Label>
          <T>{user?.email ?? 'unknown'}</T>
          <T mute style={{ fontSize: 12 }}>{Platform.OS} / {API_URL}{DEMO_MODE ? ' / demo mode' : ''}</T>
        </View>
      </Panel>

      <Panel title="Appearance">
        <View style={{ flexDirection: 'row', gap: 10, padding: 12 }}>
          {(['instrument', 'swiss'] as const).map((t) => (
            <View key={t} style={{ flex: 1 }}>
              <Button title={t === 'instrument' ? 'Panel' : 'Swiss'} kind={name === t ? 'primary' : 'outline'} onPress={() => setTheme(t)} />
            </View>
          ))}
        </View>
      </Panel>

      <Panel title="Security">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T style={{ fontWeight: '600' }}>Unlock with biometrics</T>
            <T mute style={{ fontSize: 13 }}>{bioOk === false ? 'Not available on this device' : 'Ask for Face ID or fingerprint on launch'}</T>
          </View>
          <Switch
            accessibilityLabel="Unlock with biometrics"
            value={bio && bioOk !== false}
            disabled={bioOk === false}
            trackColor={{ true: colors.primary }}
            onValueChange={(on) => { setBio(on); setBiometricPref(on) }}
          />
        </View>
      </Panel>

      <Panel title="Session">
        <View style={{ padding: 12, gap: 10 }}>
          <Button testID="sign-out" kind="outline" title="Sign out" disabled={busy} onPress={() => void signOut(false)} />
          <Button testID="sign-out-all" kind="danger" title="Sign out all devices" disabled={busy} onPress={() => void signOut(true)} />
        </View>
      </Panel>
    </Screen>
  )
}
