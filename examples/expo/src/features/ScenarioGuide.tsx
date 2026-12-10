import { useState, useSyncExternalStore } from 'react'
import { Pressable, View } from 'react-native'
import { client } from '../lib/client'
import { DEMO_MODE } from '../lib/config'
import { getPref, setPref } from '../lib/prefs'
import { useTheme } from '../lib/theme'
import { Button, Label, Panel, T } from '../components/ui'

/**
 * Scenario guide (demo script): a checklist that ticks itself as you try things.
 * Flag: EXPO_PUBLIC_FEATURE_SCENARIO_GUIDE=true|false (unset = on in demo mode).
 */
const flag = process.env.EXPO_PUBLIC_FEATURE_SCENARIO_GUIDE
const ENABLED = flag ? flag === 'true' : DEMO_MODE

const SCENARIOS = [
  { id: 1, title: 'First sign-in', how: 'Sign in. Notes load, the countdown runs, a session id shows.' },
  { id: 2, title: 'Silent refresh', how: 'Stay signed in past the countdown. One proactive refresh lands and no login screen shows.' },
  { id: 3, title: 'Cold start', how: 'Kill the app and reopen it. It refreshes from secure storage and opens on Notes.' },
  { id: 4, title: 'Parallel at expiry', how: 'Let the countdown run out, then fire 5 parallel requests. Five succeed, one refresh.' },
  { id: 5, title: 'Stolen token replay', how: 'Copy refresh token, Force refresh, wait 31 s, run ../replay-attack.sh. The app ends the session.' },
  { id: 6, title: 'Two devices', how: 'Sign in on two devices. Revoke one from the other under Devices.' },
  { id: 7, title: 'Password change', how: "Change this user's password in the admin. The other device signs out on its next refresh." },
  { id: 8, title: 'Admin revoke', how: 'Revoke the session in the Payload admin. That device signs out on its next refresh.' },
]

interface Progress {
  done: number[]
  copied: boolean
}

function load(): Progress {
  try {
    return { done: [], copied: false, ...(JSON.parse(getPref('scenarios') ?? '{}') as Partial<Progress>) }
  } catch {
    return { done: [], copied: false }
  }
}

let progress = load()
let signedInNow = false
const listeners = new Set<() => void>()

function update(next: Partial<Progress>) {
  progress = { ...progress, ...next }
  setPref('scenarios', JSON.stringify(progress))
  listeners.forEach((l) => l())
}
const tick = (id: number) => {
  if (!progress.done.includes(id)) update({ done: [...progress.done, id] })
}

// Subscribed at import time so the cold-start refresh is not missed.
if (ENABLED) {
  client.on((e) => {
    if (e.type === 'signedIn') {
      signedInNow = true
      tick(1)
    } else if (e.type === 'refreshed') {
      if (e.trigger === 'cold-start') {
        signedInNow = true
        tick(3)
      }
      if (e.trigger === 'proactive' && signedInNow) tick(2)
    } else if (e.type === 'signedOut') {
      signedInNow = false
      if (e.reason === 'refresh-rejected' && progress.copied) {
        tick(5)
        update({ copied: false })
      }
    }
  })
}

/** Called by the Debug screen. */
export const noteTokenCopied = () => {
  if (ENABLED) update({ copied: true })
}
export const noteBurst = (b: { statuses: number[]; refreshes: number }) => {
  if (ENABLED && b.refreshes === 1 && b.statuses.every((s) => s === 200)) tick(4)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function ScenarioGuide() {
  const { done } = useSyncExternalStore(subscribe, () => progress)
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  if (!ENABLED) return null
  return (
    <Panel title="Demo script" right={<Button kind="link" title={`${done.length}/${SCENARIOS.length} ${open ? 'Hide' : 'Show'}`} onPress={() => setOpen(!open)} />}>
      {open && (
        <View>
          {SCENARIOS.map((s) => {
            const ok = done.includes(s.id)
            return (
              <Pressable
                key={s.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: ok }}
                onPress={() => (ok ? update({ done: done.filter((d) => d !== s.id) }) : tick(s.id))}
                style={{ flexDirection: 'row', gap: 10, padding: 14, borderBottomWidth: 1, borderColor: colors.line }}
              >
                <T style={{ color: ok ? colors.ok : colors.mute }}>{ok ? '[x]' : '[ ]'}</T>
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={{ fontWeight: '600' }}>{s.id}. {s.title}</T>
                  <T mute style={{ fontSize: 13 }}>{s.how}</T>
                </View>
              </Pressable>
            )
          })}
          <Button kind="link" title="Reset script" onPress={() => update({ done: [], copied: false })} />
        </View>
      )}
      {!open && <Label style={{ padding: 14 }}>Eight things to try</Label>}
    </Panel>
  )
}
