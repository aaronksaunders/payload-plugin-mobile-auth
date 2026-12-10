// Non-secret UI preferences only. Tokens never touch localStorage (S1).
export type ThemeName = 'instrument' | 'swiss'

export function getTheme(): ThemeName {
  return localStorage.getItem('pref.theme') === 'swiss' ? 'swiss' : 'instrument'
}
export function applyTheme(t: ThemeName) {
  localStorage.setItem('pref.theme', t)
  document.documentElement.setAttribute('data-theme', t)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'swiss' ? '#f6f5f1' : '#0B1220')
}
export const getBiometricPref = () => localStorage.getItem('pref.biometric') === '1'
export const setBiometricPref = (on: boolean) => localStorage.setItem('pref.biometric', on ? '1' : '0')
