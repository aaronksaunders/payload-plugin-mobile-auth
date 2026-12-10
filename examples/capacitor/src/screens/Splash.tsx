import { Brand } from '../components/Brand'

export function Splash() {
  return (
    <div className="grid place-items-center" style={{ height: "100%", padding: "var(--sat) 1.5rem var(--sab)" }}>
      <div className="w-full max-w-xs enter">
        <Brand big />
        <div className="tick-rule mt-8" />
        <div className="scanbar mt-2" />
        <p className="label mt-3" role="status">Restoring session from Keychain</p>
      </div>
    </div>
  )
}
