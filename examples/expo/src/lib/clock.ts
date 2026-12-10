import { useEffect, useState } from 'react'

/** Current time, updated a few times a second for the token countdown. */
export function useNow(intervalMs = 200) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
