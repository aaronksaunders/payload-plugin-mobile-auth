import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type TextProps } from 'react-native'
import { useTheme } from '../lib/theme'

/** Text in the theme colour. `mute` for secondary text. */
export function T({ mute, style, ...props }: TextProps & { mute?: boolean }) {
  const { colors } = useTheme()
  return <Text {...props} style={[{ color: mute ? colors.mute : colors.text, fontSize: 15 }, style]} />
}

export function Label({ style, ...props }: TextProps) {
  return <T mute {...props} style={[styles.label, style]} />
}

export function Screen({ children }: { children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {children}
    </ScrollView>
  )
}

export function Panel({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.line }]}>
      <View style={[styles.panelHead, { borderColor: colors.line }]}>
        <Label style={{ color: colors.text }}>{title}</Label>
        {right}
      </View>
      {children}
    </View>
  )
}

interface ButtonProps {
  title: string
  onPress: () => void
  kind?: 'primary' | 'outline' | 'danger' | 'link'
  disabled?: boolean
  testID?: string
}

export function Button({ title, onPress, kind = 'primary', disabled, testID }: ButtonProps) {
  const { colors } = useTheme()
  const tint = kind === 'danger' ? colors.error : colors.primary
  const filled = kind === 'primary'
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind !== 'link' && { borderWidth: 1, borderColor: tint },
        filled && { backgroundColor: tint },
        { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={[styles.buttonText, { color: filled ? colors.primaryText : tint }]}>{title}</Text>
    </Pressable>
  )
}

export function Input(props: TextInputProps) {
  const { colors } = useTheme()
  return (
    <TextInput
      placeholderTextColor={colors.mute}
      {...props}
      style={[styles.input, { color: colors.text, borderColor: colors.line, backgroundColor: colors.bg }, props.style]}
    />
  )
}

export function Spinner({ label }: { label: string }) {
  const { colors } = useTheme()
  return (
    <View style={{ padding: 20, gap: 8, alignItems: 'center' }}>
      <ActivityIndicator color={colors.primary} />
      <Label>{label}</Label>
    </View>
  )
}

export function ErrorLine({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  const { colors } = useTheme()
  return (
    <View accessibilityRole="alert" style={[styles.error, { borderColor: colors.error }]}>
      <Text style={{ color: colors.error, flex: 1 }}>{children}</Text>
      {onRetry && <Button title="Retry" kind="link" onPress={onRetry} />}
    </View>
  )
}

export function Brand() {
  const { colors } = useTheme()
  return (
    <View>
      <T style={{ fontSize: 22, fontWeight: '700', color: colors.primary }}>Mobile Auth</T>
      <Label>Payload 3 / rotating refresh / Expo</Label>
    </View>
  )
}

/** Fetch failures surface as bare TypeErrors; say what happened and what to do. */
export const friendly = (e: unknown, fallback: string) =>
  e instanceof TypeError || (e instanceof Error && /fetch failed|failed to fetch|network|could not connect/i.test(e.message))
    ? "Can't reach the server. Check your connection and retry."
    : e instanceof Error && e.message ? e.message : fallback

const styles = StyleSheet.create({
  screen: { padding: 16, gap: 16 },
  label: { fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  panel: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, minHeight: 44, borderBottomWidth: 1 },
  button: { minHeight: 44, borderRadius: 6, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 13, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 6, padding: 10 },
})
