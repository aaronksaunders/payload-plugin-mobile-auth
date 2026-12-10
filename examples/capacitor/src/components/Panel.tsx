import type { ReactNode } from 'react'

export function Panel({ title, right, children, className = '' }: { title?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel enter ${className}`}>
      {title && (
        <header className="panel-head">
          <div className="flex items-center gap-2">
            <span className="rivet" aria-hidden />
            <h2 className="label !text-xs" style={{ color: 'var(--color-base-content)' }}>{title}</h2>
          </div>
          {right}
        </header>
      )}
      {children}
    </section>
  )
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="px-4 py-6" role="status" aria-live="polite">
      <div className="scanbar" />
      <p className="label mt-3">{label}</p>
    </div>
  )
}

/** Fetch failures surface as bare TypeErrors; say what happened and what to do. */
export const friendly = (e: unknown, fallback: string) =>
  e instanceof TypeError || (e instanceof Error && /failed to fetch|network|load failed/i.test(e.message))
    ? "Can't reach the server. Check your connection and retry."
    : e instanceof Error && e.message ? e.message : fallback

export function ErrorLine({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="text-sm px-3 py-2 rounded-[var(--radius-field)] border flex items-center justify-between gap-3" style={{ color: 'var(--color-error)', borderColor: 'var(--color-error)' }}>
      <span className="min-w-0">{children}</span>
      {onRetry && <button className="btn btn-sm btn-outline shrink-0" onClick={onRetry}>Retry</button>}
    </div>
  )
}
