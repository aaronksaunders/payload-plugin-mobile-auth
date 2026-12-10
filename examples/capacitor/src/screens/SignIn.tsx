import { useState, type FormEvent } from 'react'
import { LogIn, Info } from 'lucide-react'
import { client } from '../lib/client'
import { API_URL, DEMO_MODE } from '../lib/config'
import { Brand } from '../components/Brand'
import { ErrorLine } from '../components/Panel'

// Demo hints come from the gitignored .env.local (copied from dev/.env); nothing is hardcoded.
const DEMO_ACCOUNTS = [
  { name: 'Alice', email: import.meta.env.VITE_DEMO_USER_1_EMAIL as string | undefined, password: import.meta.env.VITE_DEMO_USER_1_PASSWORD as string | undefined },
  { name: 'Bob', email: import.meta.env.VITE_DEMO_USER_2_EMAIL as string | undefined, password: import.meta.env.VITE_DEMO_USER_2_PASSWORD as string | undefined },
].filter((a) => a.email && a.password)

export function SignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await client.login(email.trim(), password)
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Sign in failed. Check your details and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-full flex flex-col justify-center" style={{ padding: 'calc(var(--sat) + 1.5rem) calc(var(--sar) + 1.25rem) calc(var(--sab) + 1.5rem) calc(var(--sal) + 1.25rem)' }}>
      <div className="w-full max-w-sm mx-auto enter">
        <Brand big />
        <div className="tick-rule my-6" />
        <h1 className="display text-xl">Sign in</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--mute)' }}>You stay signed in on this device until you or an admin revokes it.</p>

        <form onSubmit={submit} className="mt-5 grid gap-4" noValidate>
          <label className="grid gap-2">
            <span className="label">Email</span>
            <input className="input w-full" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="grid gap-2">
            <span className="label">Password</span>
            <input className="input w-full" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <ErrorLine>{error}</ErrorLine>}
          <button className="btn btn-primary w-full" type="submit" disabled={busy || !email || !password}>
            <LogIn size={18} aria-hidden /> {busy ? 'Signing in' : 'Sign in'}
          </button>
        </form>

        {DEMO_MODE && DEMO_ACCOUNTS.length > 0 && (
          <div className="panel mt-6 p-3">
            <div className="flex items-center gap-2 label"><Info size={14} aria-hidden /> Demo accounts</div>
            <div className="grid grid-cols-2 gap-2 mt-3">
              {DEMO_ACCOUNTS.map((a) => (
                <button key={a.email} type="button" className="btn btn-outline btn-sm !h-11" onClick={() => { setEmail(a.email!); setPassword(a.password!) }}>
                  Fill {a.name}
                </button>
              ))}
            </div>
            <p className="label mt-3 !text-xs break-all normal-case !tracking-normal">API {API_URL}</p>
          </div>
        )}
      </div>
    </main>
  )
}
