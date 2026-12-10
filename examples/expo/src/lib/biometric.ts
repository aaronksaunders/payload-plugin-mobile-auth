import * as LocalAuthentication from 'expo-local-authentication'

/** Optional biometric gate (off by default). */
export async function biometryAvailable(): Promise<boolean> {
  return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync())
}

/** Resolves true when the user passes the gate. */
export async function authenticateUser(): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock your notes', cancelLabel: 'Cancel' })
    return result.success
  } catch {
    return false
  }
}
