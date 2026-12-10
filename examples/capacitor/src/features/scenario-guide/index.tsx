import { useState, useSyncExternalStore } from 'react'
import { ChevronDown, Check, Circle, RotateCcw } from 'lucide-react'
import { client } from '../../lib/client'
import { DEMO_MODE } from '../../lib/config'
import { Panel } from '../../components/Panel'

/**
 * Scenario guide (demo script). Seam: this folder + one import and one element in screens/Debug.tsx.
 * Flag: VITE_FEATURE_SCENARIO_GUIDE=true|false (unset = on in demo mode, off otherwise).
 * Progress is ticks only (ids and timestamps) kept in localStorage; no token material.
 */
const flag = import.meta.env.VITE_FEATURE_SCENARIO_GUIDE as string | undefined
export const SCENARIO_GUIDE_ON = flag === undefined || flag === '' ? DEMO_MODE : flag === 'true'

interface Scenario { id: number; title: string; how: string; auto: boolean }

export const SCENARIOS: Scenario[] = [
  { id: 1, title: 'First sign-in', how: 'Sign in. Notes load, the gauge counts down, a session id shows.', auto: true },
  { id: 2, title: 'Silent refresh', how: 'Stay signed in past the countdown. One proactive refresh lands and no login screen shows.', auto: true },
  { id: 3, title: 'Cold start', how: 'Kill the app and reopen it. It refreshes from secure storage and opens on Notes.', auto: true },
  { id: 4, title: 'Parallel at expiry', how: 'Let the gauge reach 0, then Fire 5 parallel requests. Five succeed, one refresh.', auto: true },
  { id: 5, title: 'Stolen token replay', how: 'Copy refresh token, Force refresh, wait 31 s, run ../replay-attack.sh. The app ends the session.', auto: true },
  { id: 6, title: 'Two devices', how: 'Sign in on iOS and Android. Revoke one from the other under Devices.', auto: false },
  { id: 7, title: 'Password change', how: 'Change this user\'s password in the admin. The other device signs out on its next refresh.', auto: false },
  { id: 8, title: 'Admin revoke', how: 'Revoke the session in the Payload admin. That device signs out on its next refresh.', auto: false },
]

type Done = Record<number, number> // scenario id -> epoch ms ticked
interface Snap { done: Done; copied: boolean; signedIn: boolean }

const KEY = 'demo.scenarios'
const listeners = new Set<() => void>()
let snap: Snap = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Snap>
    return { done: s.done ?? {}, copied: !!s.copied, signedIn: false }
  } catch { return { done: {}, copied: false, signedIn: false } }
})()

function set(next: Partial<Snap>) {
  snap = { ...snap, ...next }
  localStorage.setItem(KEY, JSON.stringify({ done: snap.done, copied: snap.copied }))
  listeners.forEach((l) => l())
}
const tick = (id: number) => { if (!snap.done[id]) set({ done: { ...snap.done, [id]: Date.now() } }) }
const untick = (id: number) => { const { [id]: _drop, ...rest } = snap.done; void _drop; set({ done: rest }) }

if (SCENARIO_GUIDE_ON && typeof window !== 'undefined') {
  client.on((e) => {
    if (e.type === 'signedIn') { set({ signedIn: true }); tick(1) }
    else if (e.type === 'refreshed') {
      if (e.trigger === 'cold-start') { set({ signedIn: true }); tick(3) }
      if (e.trigger === 'proactive' && snap.signedIn) tick(2)
    } else if (e.type === 'signedOut') {
      set({ signedIn: false })
      if (e.reason === 'refresh-rejected' && snap.copied) { tick(5); set({ copied: false }) }
    }
  })
  // The Debug panel announces what it did; this feature only listens.
  window.addEventListener('debug:copied', () => set({ copied: true }))
  window.addEventListener('debug:burst', (ev) => {
    const d = (ev as CustomEvent<{ statuses: number[]; refreshes: number }>).detail
    if (d.refreshes === 1 && d.statuses.every((s) => s === 200)) tick(4)
  })
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const useSnap = () => useSyncExternalStore(subscribe, () => snap)

export function ScenarioGuide() {
  const s = useSnap()
  const [open, setOpen] = useState(false)
  if (!SCENARIO_GUIDE_ON) return null
  const n = SCENARIOS.filter((x) => s.done[x.id]).length
  return (
    <Panel
      title="Demo script"
      right={
        <button className="tap btn btn-ghost btn-sm !px-2" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} demo script`} onClick={() => setOpen(!open)}>
          <span className="num text-sm">{n}/{SCENARIOS.length}</span>
          <ChevronDown size={16} aria-hidden style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform 200ms ease' }} />
        </button>
      }
    >
      {open && (
        <>
          <ol>
            {SCENARIOS.map((x) => {
              const ok = !!s.done[x.id]
              return (
                <li key={x.id} className="flex items-start gap-3 px-4 py-3 border-b" style={{ borderColor: 'var(--hair)' }}>
                  <button
                    className="tap grid place-items-center shrink-0 -ml-2 -my-2"
                    role="checkbox"
                    aria-checked={ok}
                    aria-label={`Scenario ${x.id}: ${x.title}`}
                    onClick={() => (ok ? untick(x.id) : tick(x.id))}
                  >
                    {ok ? <Check size={20} aria-hidden style={{ color: 'var(--color-accent)' }} /> : <Circle size={20} aria-hidden style={{ color: 'var(--mute)' }} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-medium">{x.id}. {x.title}</span>
                      <span className="label !text-xs">{ok ? (x.auto ? 'proven' : 'ticked') : x.auto ? 'auto' : 'manual'}</span>
                    </div>
                    <p className="text-sm mt-0.5" style={{ color: 'var(--mute)' }}>{x.how}</p>
                  </div>
                </li>
              )
            })}
          </ol>
          <div className="p-3 flex justify-end">
            <button className="btn btn-ghost btn-sm" onClick={() => set({ done: {}, copied: false })}><RotateCcw size={14} aria-hidden /> Reset script</button>
          </div>
        </>
      )}
    </Panel>
  )
}
