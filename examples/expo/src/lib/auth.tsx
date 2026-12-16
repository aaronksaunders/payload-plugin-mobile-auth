import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { MobileAuthEvent, MobileAuthState, SignedOutReason } from '@clearlyinnovative/payload-plugin-mobile-auth/client'
import { client } from './client'

export interface LogEntry {
  id: number
  at: number // epoch ms
  kind: 'signedIn' | 'refreshed' | 'signedOut' | 'refreshError'
  trigger?: string
  detail?: string
}

type Phase = 'booting' | 'signedOut' | 'signedIn'

interface AuthContext {
  phase: Phase
  state: MobileAuthState
  endedReason: SignedOutReason | null
  log: LogEntry[]
  /** When the current access token was issued (epoch ms) and its lifetime (ms), for the countdown. */
  issued: { at: number; ttl: number } | null
  refreshCount: number
  clearEnded: () => void
}

const Context = createContext<AuthContext | null>(null)

export function useAuth() {
  const value = useContext(Context)
  if (!value) throw new Error('useAuth outside AuthProvider')
  return value
}

const issuedNow = (exp: number) => ({ at: Date.now(), ttl: Math.max(1, exp * 1000 - Date.now()) })

/** `ready` holds back the session restore until the biometric gate (if on) is passed. */
export function AuthProvider({ children, ready }: { children: ReactNode; ready: boolean }) {
  const [phase, setPhase] = useState<Phase>('booting')
  const [state, setState] = useState<MobileAuthState>(client.getState())
  const [endedReason, setEnded] = useState<SignedOutReason | null>(null)
  const [log, setLog] = useState<LogEntry[]>([])
  const [issued, setIssued] = useState<AuthContext['issued']>(null)
  const [refreshCount, setRefreshCount] = useState(0)
  const seq = useRef(0)

  useEffect(() => {
    const push = (entry: Omit<LogEntry, 'id' | 'at'>) => {
      const id = ++seq.current
      setLog((l) => [{ ...entry, id, at: Date.now() }, ...l].slice(0, 50))
    }
    return client.on((e: MobileAuthEvent) => {
      setState(client.getState())
      if (e.type === 'signedIn') {
        setPhase('signedIn')
        setEnded(null)
        setIssued(issuedNow(e.exp))
        push({ kind: 'signedIn' })
      } else if (e.type === 'refreshed') {
        setPhase('signedIn')
        setEnded(null)
        setIssued(issuedNow(e.exp))
        setRefreshCount((n) => n + 1)
        push({ kind: 'refreshed', trigger: e.trigger })
      } else if (e.type === 'signedOut') {
        setPhase('signedOut')
        setIssued(null)
        // Only a rejection by the server shows the "session ended" screen.
        setEnded(e.reason === 'refresh-rejected' || e.reason === 'unauthorized' ? e.reason : null)
        push({ kind: 'signedOut', detail: e.reason })
      } else {
        push({ kind: 'refreshError', detail: `${e.message} (retry ${Math.round(e.retryInMs / 1000)}s)` })
      }
    })
  }, [])

  // Cold start: restore from secure storage before any protected screen shows.
  useEffect(() => {
    if (!ready) return
    let alive = true
    const minSplash = new Promise((r) => setTimeout(r, 700))
    void Promise.all([client.restore().catch((): false => false), minSplash]).then(([ok]) => {
      if (!alive) return
      setState(client.getState())
      // 'offline' = server unreachable: keep the user signed in, the retry will emit `refreshed`.
      setPhase(ok ? 'signedIn' : 'signedOut')
    })
    return () => {
      alive = false
    }
  }, [ready])

  return (
    <Context.Provider value={{ phase, state, endedReason, log, issued, refreshCount, clearEnded: () => setEnded(null) }}>
      {children}
    </Context.Provider>
  )
}
