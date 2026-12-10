import { useSyncExternalStore } from 'react'

// One shared ticking clock for every live readout (gauge, LEFT stat, status pill).
let now = Date.now()
const subs = new Set<() => void>()
let raf = 0
const tick = () => {
  now = Date.now()
  subs.forEach((f) => f())
  raf = requestAnimationFrame(tick)
}
const subscribe = (f: () => void) => {
  subs.add(f)
  if (subs.size === 1) raf = requestAnimationFrame(tick)
  return () => {
    subs.delete(f)
    if (subs.size === 0) cancelAnimationFrame(raf)
  }
}
export const useNow = () => useSyncExternalStore(subscribe, () => now, () => now)
