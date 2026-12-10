import { useCallback, useEffect, useState } from 'react'
import { Smartphone, Tablet, Globe, RefreshCw, Trash2 } from 'lucide-react'
import { client, webLabel } from '../lib/client'
import { useAuth } from '../lib/auth'
import { Panel, ErrorLine, Spinner, friendly } from '../components/Panel'

interface Row {
  id: string
  label: string
  platform: string
  os?: string
  createdAt?: string
  lastRefreshAt?: string
  current: boolean
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined)

// Session shape comes from GET /mobile/sessions; read it defensively.
const PLATFORM_NAMES: Record<string, string> = { ios: 'iOS', android: 'Android', web: 'Web' }
const GENERIC = /^(macintosh|mac|windows|linux|iphone|ipad|android|unknown)?$/i

function rowLabel(r: Record<string, unknown>): string {
  const label = str(r.label)
  const model = str(r.deviceModel)
  if (str(r.platform) === 'web') return !label || GENERIC.test(label) ? webLabel() : label
  return label ?? model ?? 'Unknown device'
}

function osText(r: Record<string, unknown>): string | undefined {
  const p = str(r.platform)
  if (p === 'web') return 'Web'
  const name = p ? (PLATFORM_NAMES[p] ?? p) : undefined
  const v = str(r.osVersion)
  return [name, v].filter(Boolean).join(' ') || undefined
}

function toRow(raw: unknown, currentSid: string | null): Row {
  const r = (raw ?? {}) as Record<string, unknown>
  const id = String(r.id ?? r.sid ?? '')
  return {
    id,
    label: rowLabel(r),
    platform: str(r.platform) ?? 'device',
    os: osText(r),
    createdAt: str(r.createdAt),
    lastRefreshAt: str(r.refreshedAt) ?? str(r.lastRefreshAt) ?? str(r.updatedAt),
    current: r.current === true || r.isCurrent === true || (currentSid !== null && id === currentSid),
  }
}

const ago = (iso?: string) => {
  if (!iso) return 'n/a'
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

function PlatformIcon({ p }: { p: string }) {
  const Icon = p === 'web' ? Globe : p === 'ios' || p === 'android' ? Smartphone : Tablet
  return <Icon size={20} aria-hidden />
}

export function Devices() {
  const { state } = useAuth()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [revoking, setRevoking] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const list = await client.sessions()
      setRows(list.map((x) => toRow(x, state.sid)))
    } catch (e) {
      setError(friendly(e, 'Could not load devices'))
    }
  }, [state.sid])

  useEffect(() => { void load() }, [load])

  async function revoke(id: string) {
    setRevoking(id)
    setError(null)
    try {
      await client.revokeSession(id)
      await load()
    } catch (e) {
      setError(friendly(e, 'Could not revoke device'))
    } finally {
      setRevoking(null)
    }
  }

  return (
    <div className="max-w-xl mx-auto grid gap-4">
      <p className="text-sm" style={{ color: 'var(--mute)' }}>Every device signed in to your account. Revoking one signs it out on its next request.</p>
      {error && <ErrorLine onRetry={() => void load()}>{error}</ErrorLine>}
      <Panel title="Your devices" right={<button className="tap btn btn-ghost btn-sm !px-2" onClick={() => void load()} aria-label="Reload devices"><RefreshCw size={16} aria-hidden /></button>}>
        {rows === null && !error ? (
          <Spinner label="Loading sessions" />
        ) : (
          <ul>
            {rows?.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3 border-b last:border-b-0 min-w-0" style={{ borderColor: 'var(--hair)' }}>
                <span style={{ color: r.current ? 'var(--color-accent)' : 'var(--mute)' }}><PlatformIcon p={r.platform} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium truncate">{r.label}</span>
                    {r.current && <span className="label !text-xs px-2 py-0.5 border rounded-[var(--radius-selector)]" style={{ color: 'var(--color-accent)', borderColor: 'var(--color-accent)' }}>This device</span>}
                  </div>
                  <div className="label !text-xs mt-1 truncate">{[r.os, `active ${ago(r.lastRefreshAt ?? r.createdAt)}`].filter(Boolean).join(' / ')}</div>
                </div>
                {!r.current && (
                  <button className="btn btn-outline btn-sm !px-3 shrink-0" disabled={revoking === r.id} onClick={() => void revoke(r.id)} aria-label={`Revoke ${r.label}`}>
                    <Trash2 size={16} aria-hidden /> <span className="hidden min-[380px]:inline">Revoke</span>
                  </button>
                )}
              </li>
            ))}
            {rows?.length === 0 && <li className="p-4 text-sm" style={{ color: 'var(--mute)' }}>No other devices yet. Sign in on a second device and it shows up here.</li>}
          </ul>
        )}
      </Panel>
    </div>
  )
}
