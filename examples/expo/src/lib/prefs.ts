import * as SecureStore from 'expo-secure-store'

// Small non-secret preferences. SecureStore is used only because it is already here and has a
// synchronous API; AsyncStorage would do just as well.
export const getPref = (key: string): string | null => {
  try {
    return SecureStore.getItem(`pref.${key}`)
  } catch {
    return null
  }
}
export const setPref = (key: string, value: string) => SecureStore.setItem(`pref.${key}`, value)

export const getBiometricPref = () => getPref('biometric') === '1'
export const setBiometricPref = (on: boolean) => setPref('biometric', on ? '1' : '0')
