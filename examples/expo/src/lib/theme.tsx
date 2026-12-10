import { createContext, useContext, useState, type ReactNode } from 'react'
import { getPref, setPref } from './prefs'

// The same two themes as the Capacitor app.
const themes = {
  instrument: { bg: '#0b1220', card: '#142238', text: '#e8eef8', mute: '#8fa3bf', line: '#243652', primary: '#d4a72c', primaryText: '#0b1220', ok: '#4ade80', error: '#f87171', dark: true },
  swiss: { bg: '#f6f5f1', card: '#ffffff', text: '#111111', mute: '#5c5c5c', line: '#cfcdc6', primary: '#e2001a', primaryText: '#ffffff', ok: '#0a7d3a', error: '#b91c1c', dark: false },
}

export type ThemeName = keyof typeof themes
export type Colors = (typeof themes)[ThemeName]

const Context = createContext<{ name: ThemeName; colors: Colors; setTheme: (t: ThemeName) => void } | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [name, setName] = useState<ThemeName>(() => (getPref('theme') === 'swiss' ? 'swiss' : 'instrument'))
  const setTheme = (t: ThemeName) => {
    setName(t)
    setPref('theme', t)
  }
  return <Context.Provider value={{ name, colors: themes[name], setTheme }}>{children}</Context.Provider>
}

export function useTheme() {
  const value = useContext(Context)
  if (!value) throw new Error('useTheme outside ThemeProvider')
  return value
}
