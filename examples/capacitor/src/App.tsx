import { useEffect, useState } from 'react'
import { NotebookText, Smartphone, Settings as SettingsIcon, Gauge as GaugeIcon, Lock } from 'lucide-react'
import { AuthProvider, useAuth } from './lib/auth'
import { DEMO_MODE, IS_NATIVE } from './lib/config'
import { authenticateUser } from './lib/biometric'
import { getBiometricPref } from './lib/prefs'
import { client } from './lib/client'
import { Brand } from './components/Brand'
import { Splash } from './screens/Splash'
import { SignIn } from './screens/SignIn'
import { SessionEnded } from './screens/SessionEnded'
import { Notes } from './screens/Notes'
import { Devices } from './screens/Devices'
import { Settings } from './screens/Settings'
import { Debug } from './screens/Debug'

type Tab = 'notes' | 'devices' | 'settings' | 'debug'

const TABS: { id: Tab; label: string; icon: typeof NotebookText; demoOnly?: boolean }[] = [
  { id: 'notes', label: 'Notes', icon: NotebookText },
  { id: 'devices', label: 'Devices', icon: Smartphone },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
  { id: 'debug', label: 'Debug', icon: GaugeIcon, demoOnly: true },
]
const TITLES: Record<Tab, string> = { notes: 'Notes', devices: 'Your devices', settings: 'Settings', debug: 'Debug panel' }

function useOffline() {
  const [off, setOff] = useState(typeof navigator !== 'undefined' && !navigator.onLine)
  useEffect(() => {
    const a = () => setOff(true), b = () => setOff(false)
    window.addEventListener('offline', a); window.addEventListener('online', b)
    return () => { window.removeEventListener('offline', a); window.removeEventListener('online', b) }
  }, [])
  return off
}

function Shell() {
  const { state, log } = useAuth()
  const offline = useOffline() || log[0]?.kind === 'refreshError'
  const [tab, setTab] = useState<Tab>('notes')
  const tabs = TABS.filter((t) => !t.demoOnly || DEMO_MODE)
  return (
    <div className="app-shell">
      <header className="topbar flex items-center justify-between">
        <div className="min-w-0">
          <div className="label !text-xs">{(state.user as { email?: string } | null)?.email ?? 'Mobile Auth'}</div>
          <h1 className="display text-lg leading-tight">{TITLES[tab]}</h1>
        </div>
        <span className="label flex items-center gap-2"><span className="signal-dot live" /> Live</span>
      </header>
      {offline && <div className="banner" role="status">Can't reach the server. Retrying in the background.</div>}
      <main className="scroll" key={tab}>
        {tab === 'notes' && <Notes />}
        {tab === 'devices' && <Devices />}
        {tab === 'settings' && <Settings />}
        {tab === 'debug' && <Debug />}
      </main>
      <nav className="tabbar" aria-label="Main">
        {tabs.map((t) => (
          <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <t.icon size={22} strokeWidth={1.75} aria-hidden />
            <span className="display !tracking-[0.06em]">{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

function Routes() {
  const { phase, endedReason } = useAuth()
  if (phase === 'booting') return <Splash />
  if (phase === 'signedOut') return endedReason ? <SessionEnded /> : <SignIn />
  return <Shell />
}

/** Optional biometric gate: off by default; runs on launch and when the app returns from the background. */
function useBiometricGate() {
  const [unlocked, setUnlocked] = useState(!(IS_NATIVE && getBiometricPref()))
  const [failed, setFailed] = useState(false)
  const run = async () => {
    setFailed(false)
    const ok = await authenticateUser()
    setUnlocked(ok)
    setFailed(!ok)
  }
  useEffect(() => { if (!unlocked) void run() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return { unlocked, failed, retry: run }
}

export default function App() {
  const gate = useBiometricGate()
  // Dev convenience: expose the client for scripted checks (demo mode only).
  useEffect(() => { if (DEMO_MODE) (window as unknown as { __client?: unknown }).__client = client }, [])
  return (
    <AuthProvider ready={gate.unlocked}>
     <div className="backdrop"><div className="frame">
      {gate.unlocked ? (
        <Routes />
      ) : (
        <main className="grid place-items-center" style={{ height: '100%', padding: '1.5rem' }}>
          <div className="w-full max-w-xs text-center grid gap-5">
            <div className="mx-auto"><Brand big /></div>
            <Lock className="mx-auto" size={28} style={{ color: 'var(--color-primary)' }} aria-hidden />
            <p className="label">{gate.failed ? 'Locked' : 'Waiting for biometrics'}</p>
            <button className="btn btn-primary" onClick={() => void gate.retry()}>Unlock</button>
          </div>
        </main>
      )}
     </div></div>
    </AuthProvider>
  )
}
