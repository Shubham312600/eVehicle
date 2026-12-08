import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import type { Feature } from '../data/types';
import { colors, spacing } from '../theme';

export function ScreenHeader({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={styles.backButton}>
        <Text style={styles.backText}>‹</Text>
      </Pressable>
      <View style={styles.headerCopy}>
        <Text style={styles.headerTitle}>{title}</Text>
        {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? <Pressable onPress={onAction}><Text style={styles.sectionAction}>{action}  ›</Text></Pressable> : null}
    </View>
  );
}

export function Surface({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.surface, style]}>{children}</View>;
}

export function PrimaryButton({ title, onPress, disabled, compact }: { title: string; onPress: () => void; disabled?: boolean; compact?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.primaryButton, compact && styles.compactButton, disabled && styles.disabledButton]}>
      <Text style={styles.primaryButtonText}>{title}</Text>
    </Pressable>
  );
}

export function SecondaryButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.secondaryButton}>
      <Text style={styles.secondaryButtonText}>{title}</Text>
    </Pressable>
  );
}

export function RegistrationInput({ value, onChangeText, onSubmit, placeholder = 'Enter vehicle number' }: {
  value: string;
  onChangeText: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
}) {
  return (
    <View style={styles.inputShell}>
      <Text style={styles.inputIcon}>▣</Text>
      <TextInput
        accessibilityLabel="Vehicle registration number"
        autoCapitalize="characters"
        autoCorrect={false}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        returnKeyType="search"
        style={styles.input}
        value={value}
      />
    </View>
  );
}

export function MockNotice({ children = 'PREVIEW • SOME SERVICES ARE NOT CONNECTED' }: { children?: string }) {
  return (
    <View style={styles.mockNotice}>
      <Text style={styles.mockNoticeIcon}>ⓘ</Text>
      <Text style={styles.mockNoticeText}>{children}</Text>
    </View>
  );
}

export function ConsentToggle({ checked, onToggle }: { checked: boolean; onToggle: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onToggle} style={styles.consentRow}>
      <View style={[styles.consentBox, checked && styles.consentBoxChecked]}>
        {checked ? <Text style={styles.consentTick}>✓</Text> : null}
      </View>
      <Text style={styles.consentText}>I own this vehicle or have the owner’s permission, and agree to send its registration number to the selected provider for this lookup.</Text>
    </Pressable>
  );
}

export function FeatureTile({ feature, onPress }: { feature: Feature; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.featureTile}>
      <View style={[styles.featureIcon, { backgroundColor: feature.tint }]}><Text style={styles.featureGlyph}>{feature.icon}</Text></View>
      <Text numberOfLines={2} style={styles.featureTitle}>{feature.title}</Text>
    </Pressable>
  );
}

export function ValueRow({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <View style={styles.valueRow}>
      <Text style={styles.valueLabel}>{label}</Text>
      <Text style={[styles.valueText, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
  );
}

export const commonStyles = StyleSheet.create({
  scrollContent: { padding: spacing.md, paddingBottom: 30, gap: spacing.md },
  body: { fontSize: 14, lineHeight: 21, color: colors.muted },
  title: { fontSize: 22, fontWeight: '800', color: colors.ink },
  error: { color: colors.red, fontSize: 13, lineHeight: 19 },
  empty: { alignItems: 'center', paddingVertical: 28, gap: 8 },
});

const styles = StyleSheet.create({
  header: { minHeight: 66, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, gap: 12, backgroundColor: colors.background },
  backButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 34, lineHeight: 36, color: colors.ink, marginTop: -5 },
  headerCopy: { flex: 1 },
  headerTitle: { fontSize: 19, fontWeight: '800', color: colors.ink },
  headerSubtitle: { fontSize: 12, color: colors.muted, marginTop: 2 },
  sectionRow: { minHeight: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  sectionAction: { fontSize: 13, fontWeight: '700', color: colors.blue },
  surface: { backgroundColor: colors.surface, borderRadius: 18, padding: spacing.md, borderWidth: 1, borderColor: colors.line },
  primaryButton: { minHeight: 50, borderRadius: 14, backgroundColor: colors.blue, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.md },
  compactButton: { minHeight: 42, alignSelf: 'flex-start', paddingHorizontal: 18 },
  disabledButton: { opacity: 0.48 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  secondaryButton: { minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: colors.line, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16 },
  secondaryButtonText: { color: colors.blue, fontSize: 14, fontWeight: '800' },
  inputShell: { height: 54, flexDirection: 'row', alignItems: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: '#FFFFFF', paddingHorizontal: 14, gap: 10 },
  inputIcon: { color: colors.blue, fontSize: 18 },
  input: { flex: 1, height: '100%', color: colors.ink, fontSize: 16, fontWeight: '700', letterSpacing: 0.6 },
  mockNotice: { backgroundColor: colors.amberSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  mockNoticeIcon: { color: colors.amber, fontSize: 15, fontWeight: '800' },
  mockNoticeText: { flex: 1, color: colors.amber, fontSize: 11, lineHeight: 16, fontWeight: '700' },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 3 },
  consentBox: { width: 21, height: 21, borderWidth: 1.5, borderColor: colors.muted, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  consentBoxChecked: { borderColor: colors.blue, backgroundColor: colors.blue },
  consentTick: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
  consentText: { flex: 1, color: colors.slate, fontSize: 12, lineHeight: 18 },
  featureTile: { width: '23%', minWidth: 72, alignItems: 'center', gap: 8, paddingVertical: 8 },
  featureIcon: { width: 52, height: 52, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  featureGlyph: { fontSize: 23 },
  featureTitle: { color: colors.ink, fontSize: 11, lineHeight: 15, fontWeight: '700', textAlign: 'center' },
  valueRow: { minHeight: 43, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  valueLabel: { color: colors.muted, fontSize: 13, flex: 1 },
  valueText: { color: colors.ink, fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
});
