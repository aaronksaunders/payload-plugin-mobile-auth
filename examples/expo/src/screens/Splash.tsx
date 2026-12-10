import { View } from 'react-native'
import { Brand, Spinner } from '../components/ui'

export function Splash() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 24 }}>
      <Brand />
      <Spinner label="Restoring session from secure storage" />
    </View>
  )
}
