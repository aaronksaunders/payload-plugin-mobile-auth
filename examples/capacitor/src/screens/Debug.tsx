import { useState } from 'react'
import { Clipboard } from '@capacitor/clipboard'
import { Copy, Check, Zap, Layers } from 'lucide-react'
import { client } from '../lib/client'
import { useAuth, type LogEntry } from '../lib/auth'
import { useNow } from '../lib/clock'
import { Gauge } from '../components/Gauge'
import { Panel, ErrorLine } from '../components/Panel'
import { ScenarioGuide } from '../features/scenario-guide'

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour12: false })

function logText(e: LogEntry) {
  switch (e.kind) {
    case 'signedIn': return 'Signed in'
    case 'refreshed': return `Refreshed${e.grace ? ' (grace replay)' : ''}`
    case 'signedOut': return `Signed out: ${e.detail}`
    case 'refreshError': return `Refresh error: ${e.detail}`
  }
}

export function Debug() {
  const { issued, log, refreshCount } = useAuth()
  const now = useNow()
  const live = client.getState() // single source: same exp and same clock as the gauge
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'refresh' | 'parallel' | null>(null)
  const [parallel, setParallel] = useState<{ statuses: number[]; refreshes: number; ms: number } | null>(null)

  async function copyToken() {
    setError(null)
    try {
      const t = await client.debugGetRefreshToken()
      if (!t) throw new Error('No refresh token stored')
      // Native clipboard on iOS/Android: the Android WebView refuses navigator.clipboard writes.
      await Clipboard.write({ string: t })
      setCopied(true)
      window.dispatchEvent(new CustomEvent('debug:copied'))
      setTimeout(() => setCopied(false), 1800)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not copy refresh token')
    }
  }

  async function force() {
    setBusy('refresh')
    setError(null)
    try { await client.refresh() } catch (e) { setError(e instanceof Error ? e.message : 'Refresh failed') } finally { setBusy(null) }
  }

  async function fire() {
    setBusy('parallel')
    setError(null)
    setParallel(null)
    let refreshes = 0
    const off = client.on((e) => { if (e.type === 'refreshed') refreshes++ })
    const t0 = performance.now()
    try {
      const results = await Promise.all(Array.from({ length: 5 }, () => client.fetch('/api/notes?limit=1')))
      const burst = { statuses: results.map((r) => r.status), refreshes, ms: Math.round(performance.now() - t0) }
      setParallel(burst)
      window.dispatchEvent(new CustomEvent('debug:burst', { detail: burst }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Parallel requests failed')
    } finally {
      off()
      setBusy(null)
    }
  }

  const secs = live.exp ? Math.max(0, live.exp - now / 1000) : 0
  const refreshing = live.refreshing || busy === 'refresh'

  return (
    <div className="max-w-xl mx-auto grid gap-4">
      <Panel title="Access token" right={<span className="label flex items-center gap-2"><span className={`signal-dot ${refreshing ? 'live' : ''}`} style={{ background: refreshing ? 'var(--color-primary)' : undefined }} /> {refreshing ? 'Refreshing' : 'Idle'}</span>}>
        <div className="px-4 pt-4 pb-3">
          <Gauge issued={issued} exp={live.exp} warnBelow={Math.min(15, (issued?.ttl ?? 60000) / 4000)} />
          <dl className="grid grid-cols-3 gap-2 mt-3 text-center">
            <div><dt className="label !text-xs">Lifetime</dt><dd className="num">{issued ? Math.round(issued.ttl / 1000) : '--'}s</dd></div>
            <div><dt className="label !text-xs">Refreshes</dt><dd className="num">{refreshCount}</dd></div>
            <div><dt className="label !text-xs">Left</dt><dd className="num">{secs.toFixed(1)}s</dd></div>
          </dl>
        </div>
        <div className="tick-rule" />
        <div className="px-4 py-3">
          <div className="label">Session id</div>
          <div className="num text-sm break-all mt-0.5" data-testid="sid">{live.sid ?? 'none'}</div>
        </div>
      </Panel>

      {error && <ErrorLine>{error}</ErrorLine>}

      <Panel title="Controls">
        <div className="p-4 grid grid-cols-2 gap-3">
          <button className="btn btn-primary" disabled={busy !== null} onClick={() => void force()}><Zap size={16} aria-hidden /> Force refresh</button>
          <button className="btn btn-outline" onClick={() => void copyToken()}>{copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied ? 'Copied' : 'Copy token'}</button>
          <button className="btn btn-outline col-span-2" disabled={busy !== null} onClick={() => void fire()}><Layers size={16} aria-hidden /> {busy === 'parallel' ? 'Firing' : 'Fire 5 parallel requests'}</button>
        </div>
        {parallel && (
          <div className="px-4 pb-4" role="status">
            <div className="tick-rule mb-3" />
            <div className="flex items-baseline justify-between gap-3">
              <div className="label">Refreshes during burst</div>
              <div className="num text-xl" style={{ color: parallel.refreshes <= 1 ? 'var(--color-accent)' : 'var(--color-error)' }} data-testid="parallel-refreshes">{parallel.refreshes}</div>
            </div>
            <div className="num text-xs mt-1" style={{ color: 'var(--mute)' }}>status {parallel.statuses.join(' ')} / {parallel.ms} ms</div>
            <p className="text-sm mt-2" style={{ color: 'var(--mute)' }}>Five calls, at most one refresh: they share a single flight. Zero is normal while the token is fresh; let the gauge run low to see one.</p>
          </div>
        )}
      </Panel>

      <ScenarioGuide />

      <Panel title="Refresh log" right={<span className="label">{log.length} events</span>}>
        {log.length === 0 ? (
          <p className="p-4 text-sm" style={{ color: 'var(--mute)' }}>No events yet.</p>
        ) : (
          <ul>
            {log.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-3 border-b last:border-b-0" style={{ borderColor: 'var(--hair)' }}>
                <span className="num text-xs" style={{ color: 'var(--mute)' }}>{time(e.at)}</span>
                <span className="flex-1 text-sm">{logText(e)}</span>
                {e.trigger && <span className="label !text-xs px-2 py-0.5 border rounded-[var(--radius-selector)]" style={{ color: e.trigger === 'retry-401' ? 'var(--color-primary)' : undefined }}>{e.trigger}</span>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
