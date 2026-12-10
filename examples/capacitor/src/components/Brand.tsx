import { ShieldCheck } from 'lucide-react'

export function Brand({ big = false }: { big?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid place-items-center rounded-[var(--radius-box)] border" style={{ width: big ? 48 : 32, height: big ? 48 : 32, borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}>
        <ShieldCheck size={big ? 26 : 18} strokeWidth={1.75} aria-hidden />
      </span>
      <div className="leading-tight">
        <div className={`display ${big ? 'text-lg' : 'text-sm'}`}>Mobile Auth</div>
        <div className="label !text-xs">Payload 3 / rotating refresh</div>
      </div>
    </div>
  )
}
