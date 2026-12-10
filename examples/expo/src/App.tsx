import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { AuthProvider, useAuth } from './lib/auth'
import { DEMO_MODE } from './lib/config'
import { authenticateUser } from './lib/biometric'
import { getBiometricPref } from './lib/prefs'
import { ThemeProvider, useTheme } from './lib/theme'
import { Brand, Button, Label, T } from './components/ui'
import { Splash } from './screens/Splash'
import { SignIn } from './screens/SignIn'
import { SessionEnded } from './screens/SessionEnded'
import { Notes } from './screens/Notes'
import { Devices } from './screens/Devices'
import { Settings } from './screens/Settings'
import { Debug } from './screens/Debug'

// Four screens do not need a navigation library: a tab is just a piece of state.
const TABS = [
  { id: 'notes', label: 'Notes', title: 'Notes', Screen: Notes },
  { id: 'devices', label: 'Devices', title: 'Your devices', Screen: Devices },
  { id: 'settings', label: 'Settings', title: 'Settings', Screen: Settings },
  ...(DEMO_MODE ? [{ id: 'debug', label: 'Debug', title: 'Debug panel', Screen: Debug }] : []),
]

function Shell() {
  const { state, log } = useAuth()
  const { colors } = useTheme()
  const [tab, setTab] = useState('notes')
  const current = TABS.find((t) => t.id === tab) ?? TABS[0]!
  const offline = log[0]?.kind === 'refreshError'
  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.topbar, { borderColor: colors.line }]}>
        <Label>{(state.user as { email?: string } | null)?.email ?? 'Mobile Auth'}</Label>
        <T style={{ fontSize: 20, fontWeight: '700' }}>{current.title}</T>
      </View>
      {offline && <T style={[styles.banner, { color: colors.primary }]}>Can't reach the server. Retrying in the background.</T>}
      <View style={{ flex: 1 }}>
        <current.Screen />
      </View>
      <View accessibilityRole="tablist" style={[styles.tabbar, { borderColor: colors.line }]}>
        {TABS.map((t) => (
          <Pressable key={t.id} testID={`tab-${t.id}`} accessibilityRole="tab" accessibilityState={{ selected: t.id === current.id }} style={styles.tab} onPress={() => setTab(t.id)}>
            <Label style={{ color: t.id === current.id ? colors.primary : colors.mute, fontWeight: '700' }}>{t.label}</Label>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

function Routes() {
  const { phase, endedReason } = useAuth()
  if (phase === 'booting') return <Splash />
  if (phase === 'signedOut') return endedReason ? <SessionEnded /> : <SignIn />
  return <Shell />
}

/** Optional biometric gate: off by default; runs on launch. */
function Gate() {
  const [unlocked, setUnlocked] = useState(() => !getBiometricPref())
  const [failed, setFailed] = useState(false)
  const unlock = async () => {
    setFailed(false)
    const ok = await authenticateUser()
    setUnlocked(ok)
    setFailed(!ok)
  }
  useEffect(() => {
    if (!unlocked) void unlock()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AuthProvider ready={unlocked}>
      {unlocked ? (
        <Routes />
      ) : (
        <View style={styles.locked}>
          <Brand />
          <Label>{failed ? 'Locked' : 'Waiting for biometrics'}</Label>
          <Button title="Unlock" onPress={() => void unlock()} />
        </View>
      )}
    </AuthProvider>
  )
}

function Frame() {
  const { colors } = useTheme()
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={colors.dark ? 'light' : 'dark'} />
      <Gate />
    </SafeAreaView>
  )
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Frame />
      </ThemeProvider>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  topbar: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  banner: { padding: 8, textAlign: 'center', fontSize: 12 },
  tabbar: { flexDirection: 'row', borderTopWidth: 1 },
  tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  locked: { flex: 1, justifyContent: 'center', padding: 24, gap: 20 },
})
