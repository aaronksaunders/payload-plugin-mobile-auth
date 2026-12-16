import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { MobileAuthEvent, MobileAuthState, SignedOutReason } from '@clearlyinnovative/payload-plugin-mobile-auth/client'
import { client } from './client'

export interface LogEntry {
  id: number
  at: number // epoch ms
  kind: 'signedIn' | 'refreshed' | 'signedOut' | 'refreshError'
  trigger?: string
  grace?: boolean
  detail?: string
}

type Phase = 'booting' | 'signedOut' | 'signedIn'

interface AuthCtx {
  phase: Phase
  state: MobileAuthState
  endedReason: SignedOutReason | null
  log: LogEntry[]
  /** Epoch ms of the last signedIn/refreshed event and the lifetime it granted, for the gauge. */
  issued: { at: number; ttl: number } | null
  refreshCount: number
  clearEnded: () => void
}

const Ctx = createContext<AuthCtx | null>(null)
export const useAuth = () => {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}

export function AuthProvider({ children, ready }: { children: ReactNode; ready: boolean }) {
  const [phase, setPhase] = useState<Phase>('booting')
  const [state, setState] = useState<MobileAuthState>(client.getState())
  const [endedReason, setEnded] = useState<SignedOutReason | null>(null)
  const [log, setLog] = useState<LogEntry[]>([])
  const [issued, setIssued] = useState<AuthCtx['issued']>(null)
  const [refreshCount, setRefreshCount] = useState(0)
  const seq = useRef(0)

  useEffect(() => {
    const push = (e: Omit<LogEntry, 'id' | 'at'>) =>
      setLog((l) => [{ ...e, id: ++seq.current, at: Date.now() }, ...l].slice(0, 50))
    const off = client.on((e: MobileAuthEvent) => {
      setState(client.getState())
      if (e.type === 'signedIn') {
        setPhase('signedIn')
        setEnded(null)
        setIssued({ at: Date.now(), ttl: Math.max(1, e.exp * 1000 - Date.now()) })
        push({ kind: 'signedIn' })
      } else if (e.type === 'refreshed') {
        setPhase((p) => (p === 'signedIn' ? p : 'signedIn'))
        setEnded(null)
        setIssued({ at: Date.now(), ttl: Math.max(1, e.exp * 1000 - Date.now()) })
        setRefreshCount((n) => n + 1)
        push({ kind: 'refreshed', trigger: e.trigger, grace: e.grace })
      } else if (e.type === 'signedOut') {
        setPhase('signedOut')
        setIssued(null)
        setEnded(e.reason === 'refresh-rejected' || e.reason === 'unauthorized' ? e.reason : null)
        push({ kind: 'signedOut', detail: e.reason })
      } else if (e.type === 'refreshError') {
        push({ kind: 'refreshError', detail: `${e.message} (retry ${Math.round(e.retryInMs / 1000)}s)` })
      }
    })
    return off
  }, [])

  // Cold start: restore from secure storage before any protected screen shows.
  useEffect(() => {
    if (!ready) return
    let alive = true
    const minSplash = new Promise((r) => setTimeout(r, 700))
    Promise.all([client.restore().catch((): false => false), minSplash]).then(([ok]) => {
      if (!alive) return
      setState(client.getState())
      // 'offline' = server unreachable; keep the user signed in, the retry will emit `refreshed`.
      setPhase(ok ? 'signedIn' : 'signedOut')
      if (ok === true) {
        const s = client.getState()
        if (s.exp) setIssued((cur) => cur ?? { at: Date.now(), ttl: Math.max(1, s.exp! * 1000 - Date.now()) })
      }
    })
    return () => {
      alive = false
    }
  }, [ready])

  return (
    <Ctx.Provider value={{ phase, state, endedReason, log, issued, refreshCount, clearEnded: () => setEnded(null) }}>
      {children}
    </Ctx.Provider>
  )
}
