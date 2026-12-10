import { useState } from 'react'
import { View } from 'react-native'
import { client } from '../lib/client'
import { API_URL, DEMO_MODE } from '../lib/config'
import { Brand, Button, ErrorLine, Input, Label, Panel, Screen, T, friendly } from '../components/ui'

// Demo buttons come from the gitignored .env (copied from dev/.env); nothing is hardcoded.
const DEMO_ACCOUNTS = [
  { name: 'Alice', email: process.env.EXPO_PUBLIC_DEMO_USER_1_EMAIL, password: process.env.EXPO_PUBLIC_DEMO_USER_1_PASSWORD },
  { name: 'Bob', email: process.env.EXPO_PUBLIC_DEMO_USER_2_EMAIL, password: process.env.EXPO_PUBLIC_DEMO_USER_2_PASSWORD },
].filter((a) => a.email && a.password)

export function SignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (busy || !email || !password) return
    setBusy(true)
    setError(null)
    try {
      await client.login(email.trim(), password)
    } catch (e) {
      setError(friendly(e, 'Sign in failed. Check your details and try again.'))
      setBusy(false)
    }
  }

  return (
    <Screen>
      <View style={{ paddingTop: 24, gap: 16 }}>
        <Brand />
        <T style={{ fontSize: 24, fontWeight: '700' }}>Sign in</T>
        <T mute>You stay signed in on this device until you or an admin revokes it.</T>
        <Label>Email</Label>
        <Input testID="email" accessibilityLabel="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" />
        <Label>Password</Label>
        <Input testID="password" accessibilityLabel="Password" value={password} onChangeText={setPassword} secureTextEntry textContentType="password" onSubmitEditing={() => void submit()} />
        {error && <ErrorLine>{error}</ErrorLine>}
        <Button testID="sign-in" title={busy ? 'Signing in' : 'Sign in'} disabled={busy || !email || !password} onPress={() => void submit()} />
      </View>

      {DEMO_MODE && (
        <Panel title="Demo mode">
          <View style={{ padding: 12, gap: 10 }}>
            {DEMO_ACCOUNTS.map((a) => (
              <Button key={a.email} testID={`fill-${a.name.toLowerCase()}`} kind="outline" title={`Fill ${a.name}`} onPress={() => { setEmail(a.email!); setPassword(a.password!) }} />
            ))}
            <T mute style={{ fontSize: 12 }}>API {API_URL}</T>
          </View>
        </Panel>
      )}
    </Screen>
  )
}
