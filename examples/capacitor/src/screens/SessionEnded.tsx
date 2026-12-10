import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { Brand } from '../components/Brand'

export function SessionEnded() {
  const { endedReason, clearEnded } = useAuth()
  return (
    <main className="min-h-full flex flex-col justify-center" style={{ padding: 'calc(var(--sat) + 1.5rem) calc(var(--sar) + 1.25rem) calc(var(--sab) + 1.5rem) calc(var(--sal) + 1.25rem)' }}>
      <div className="w-full max-w-sm mx-auto enter">
        <Brand />
        <div className="tick-rule my-6" />
        <div className="panel p-5" style={{ borderColor: 'var(--color-primary)' }}>
          <ShieldAlert size={28} style={{ color: 'var(--color-primary)' }} aria-hidden />
          <h1 className="display text-xl mt-3">Your session ended</h1>
          <p className="text-sm mt-2" style={{ color: 'var(--mute)' }}>
            {endedReason === 'refresh-rejected'
              ? 'The server no longer accepts the refresh token from this device. Either an admin revoked the session, or an older token was replayed and the whole session was shut down as a safety measure.'
              : 'The server rejected this device. Sign in again to continue.'}
          </p>
          <p className="label mt-3 !text-xs">Reason</p>
          <p className="text-xs mt-1 break-words" style={{ color: 'var(--mute)' }}>{endedReason === 'refresh-rejected' ? 'Refresh rejected (revoked or reused)' : endedReason}</p>
          <button className="btn btn-primary w-full mt-5" onClick={clearEnded}>Sign in again</button>
        </div>
      </div>
    </main>
  )
}
