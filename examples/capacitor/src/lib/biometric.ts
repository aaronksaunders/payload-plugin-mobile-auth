import { IS_NATIVE } from './config'

/** Optional biometric gate (off by default). Native only; web has no biometrics. */
export async function biometryAvailable(): Promise<boolean> {
  if (!IS_NATIVE) return false
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
    return (await BiometricAuth.checkBiometry()).isAvailable
  } catch {
    return false
  }
}

/** Resolves true when the user passes the gate. */
export async function authenticateUser(): Promise<boolean> {
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
    await BiometricAuth.authenticate({ reason: 'Unlock your notes', cancelTitle: 'Cancel', allowDeviceCredential: true })
    return true
  } catch {
    return false
  }
}
