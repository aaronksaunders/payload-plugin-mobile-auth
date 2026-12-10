import { useEffect, useState } from 'react'
import { useNow } from '../lib/clock'

const R = 78
const START = 135 // degrees, bottom-left
const SWEEP = 270

const polar = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180
  return [100 + r * Math.cos(a), 100 + r * Math.sin(a)] as const
}
const arc = (from: number, to: number, r: number) => {
  const [x1, y1] = polar(from, r)
  const [x2, y2] = polar(to, r)
  const large = to - from > 180 ? 1 : 0
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}
const easeOutBack = (t: number) => {
  const c1 = 1.4
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
}

/**
 * Access-token lifetime as a sweeping gauge. Needle = remaining fraction of the lifetime granted by the
 * last sign-in or refresh. On each new `issued` it winds up from empty to full with a slight overshoot.
 */
export function Gauge({ issued, exp, warnBelow }: { issued: { at: number; ttl: number } | null; exp: number | null; warnBelow: number }) {
  const now = useNow()
  const [wind, setWind] = useState(1) // 0..1 progress of the wind-up animation

  useEffect(() => {
    if (!issued) return
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 500)
      setWind(p)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    setWind(0)
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [issued?.at]) // eslint-disable-line react-hooks/exhaustive-deps

  const remainingMs = exp ? Math.max(0, exp * 1000 - now) : 0
  const frac = issued && exp ? Math.min(1, remainingMs / issued.ttl) : 0
  const shown = Math.max(0, Math.min(1.04, frac * easeOutBack(wind)))
  const secs = remainingMs / 1000
  const low = secs <= warnBelow
  const color = !exp ? 'var(--hair)' : low ? 'var(--color-primary)' : 'var(--color-accent)'
  const end = START + SWEEP * Math.min(1, shown)
  const nd = START + SWEEP * Math.min(1.04, shown)
  const needleA = polar(nd, 52)
  const needle = polar(nd, R - 12)

  const ticks = Array.from({ length: 31 }, (_, i) => {
    const deg = START + (SWEEP * i) / 30
    const major = i % 5 === 0
    const [x1, y1] = polar(deg, major ? 88 : 91)
    const [x2, y2] = polar(deg, 97)
    return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--mute)" strokeWidth={major ? 1.6 : 0.8} opacity={major ? 0.9 : 0.55} />
  })

  return (
    <div className="relative mx-auto" style={{ width: 'min(100%, 17rem)' }}>
      <svg viewBox="0 8 200 150" role="img" aria-label={`Access token expires in ${Math.ceil(secs)} seconds`} className="block w-full h-auto">
        {ticks}
        <path d={arc(START, START + SWEEP, R)} fill="none" stroke="var(--hair)" strokeWidth="9" strokeLinecap="butt" />
        {shown > 0.002 && <path d={arc(START, Math.max(START + 0.5, end), R)} fill="none" stroke={color} strokeWidth="9" strokeLinecap="butt" />}
        {exp && <line x1={needleA[0]} y1={needleA[1]} x2={needle[0]} y2={needle[1]} stroke="var(--color-base-content)" strokeWidth="2.5" strokeLinecap="round" />}
        
      </svg>
      <div className="absolute inset-x-0 text-center" style={{ top: "60%" }}>
        <div className="num text-4xl leading-none" style={{ color }}>{exp ? secs.toFixed(1) : '--'}</div>
        <div className="label mt-1">seconds left</div>
      </div>
    </div>
  )
}
