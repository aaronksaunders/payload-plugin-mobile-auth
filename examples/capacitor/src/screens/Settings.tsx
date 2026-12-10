import { useEffect, useState } from 'react'
import { LogOut, ShieldOff, Fingerprint, Palette } from 'lucide-react'
import { client } from '../lib/client'
import { useAuth } from '../lib/auth'
import { API_URL, DEMO_MODE, PLATFORM } from '../lib/config'
import { applyTheme, getBiometricPref, getTheme, setBiometricPref, type ThemeName } from '../lib/prefs'
import { biometryAvailable } from '../lib/biometric'
import { Panel } from '../components/Panel'

function Row({ icon, title, hint, children }: { icon: React.ReactNode; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b last:border-b-0 min-h-14" style={{ borderColor: 'var(--hair)' }}>
      <span style={{ color: 'var(--mute)' }}>{icon}</span>
      <div className="flex-1 min-w-[10rem]">
        <div className="font-medium">{title}</div>
        {hint && <div className="text-sm" style={{ color: 'var(--mute)' }}>{hint}</div>}
      </div>
      {children}
    </div>
  )
}

export function Settings() {
  const { state } = useAuth()
  const [theme, setTheme] = useState<ThemeName>(getTheme())
  const [bio, setBio] = useState(getBiometricPref())
  const [bioOk, setBioOk] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<'one' | 'all' | null>(null)
  const user = state.user as { email?: string } | null

  useEffect(() => { void biometryAvailable().then(setBioOk) }, [])

  const pickTheme = (t: ThemeName) => { setTheme(t); applyTheme(t) }

  return (
    <div className="max-w-xl mx-auto grid gap-4">
      <Panel title="Account">
        <div className="px-4 py-3">
          <div className="label">Signed in as</div>
          <div className="mt-0.5 break-all">{user?.email ?? 'unknown'}</div>
          <div className="label mt-2 !text-xs normal-case !tracking-normal [overflow-wrap:anywhere]">{PLATFORM} / {API_URL}{DEMO_MODE ? ' / demo mode' : ''}</div>
        </div>
      </Panel>

      <Panel title="Appearance">
        <Row icon={<Palette size={20} aria-hidden />} title="Theme" hint={theme === 'instrument' ? 'Instrument panel' : 'Swiss grid'}>
          <div role="radiogroup" aria-label="Theme" className="join">
            {(['instrument', 'swiss'] as const).map((t) => (
              <button key={t} role="radio" aria-checked={theme === t} className={`join-item btn btn-sm !px-3 ${theme === t ? 'btn-primary' : 'btn-outline'}`} onClick={() => pickTheme(t)}>
                {t === 'instrument' ? 'Panel' : 'Swiss'}
              </button>
            ))}
          </div>
        </Row>
      </Panel>

      <Panel title="Security">
        <Row icon={<Fingerprint size={20} aria-hidden />} title="Unlock with biometrics" hint={bioOk === false ? 'Not available on this device' : 'Ask for Face ID or fingerprint on launch'}>
          <input type="checkbox" className="toggle toggle-primary" aria-label="Unlock with biometrics" checked={bio && bioOk !== false} disabled={bioOk === false} onChange={(e) => { setBio(e.target.checked); setBiometricPref(e.target.checked) }} />
        </Row>
      </Panel>

      <Panel title="Session">
        <div className="p-4 grid gap-3">
          <button className="btn btn-outline" disabled={busy !== null} onClick={async () => { setBusy('one'); try { await client.logout() } finally { setBusy(null) } }}>
            <LogOut size={18} aria-hidden /> Sign out
          </button>
          <button className="btn btn-error btn-outline" disabled={busy !== null} onClick={async () => { setBusy('all'); try { await client.logout({ allSessions: true }) } finally { setBusy(null) } }}>
            <ShieldOff size={18} aria-hidden /> Sign out all devices
          </button>
        </div>
      </Panel>
    </div>
  )
}
