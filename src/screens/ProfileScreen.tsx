import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MockNotice, PrimaryButton, SecondaryButton, SectionTitle, Surface, commonStyles } from '../components/ui';
import { colors } from '../theme';

const items = [
  ['👤', 'Account', 'Sign-in uses the configured OpenID Connect provider'],
  ['🔔', 'Reminders', 'Local reminder setup can be added later'],
  ['🛡️', 'Privacy', 'Vehicle lookup is sent only to the configured service after consent'],
  ['❔', 'Help and support', 'Support links are not connected'],
];

export function ProfileScreen({ onBack, authConfigured, signedIn, busy, error, onSignIn, onSignOut }: {
  onBack: () => void;
  authConfigured: boolean;
  signedIn: boolean;
  busy: boolean;
  error: string;
  onSignIn: () => void;
  onSignOut: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={commonStyles.scrollContent}>
      <Text style={styles.back} onPress={onBack}>‹  Home</Text>
      <Text style={commonStyles.title}>Profile</Text>
      <MockNotice />
      <Surface style={styles.profileCard}>
        <View style={styles.avatar}><Text style={styles.avatarText}>V</Text></View>
        <Text style={styles.name}>{signedIn ? 'VehicleInfo account' : 'VehicleInfo guest'}</Text>
        <Text style={styles.caption}>{signedIn ? 'Signed in · access token stored securely on this device' : 'Guest mode · vehicle lookup requires sign-in'}</Text>
        {signedIn
          ? <SecondaryButton title="Sign out" onPress={onSignOut} />
          : <PrimaryButton title={busy ? 'Connecting…' : 'Sign in securely'} onPress={onSignIn} disabled={!authConfigured || busy} compact />}
        {!authConfigured && !signedIn ? <Text style={styles.authHint}>Sign-in will be available when an approved OpenID Connect issuer is configured.</Text> : null}
        {error ? <Text style={commonStyles.error}>{error}</Text> : null}
      </Surface>
      <Surface style={styles.menu}>
        <SectionTitle title="Preferences and help" />
        {items.map(([icon, title, description]) => <View key={title} style={styles.item}>
          <Text style={styles.icon}>{icon}</Text><View style={{ flex: 1, gap: 3 }}><Text style={styles.itemTitle}>{title}</Text><Text style={styles.description}>{description}</Text></View><Text style={styles.arrow}>›</Text>
        </View>)}
      </Surface>
      <Text style={styles.version}>eVehicle preview · 1.0.0</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  back: { color: colors.blue, fontSize: 14, fontWeight: '800', paddingVertical: 4 },
  profileCard: { alignItems: 'center', paddingVertical: 22, gap: 6 }, avatar: { width: 66, height: 66, borderRadius: 23, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center', marginBottom: 5 },
  avatarText: { color: '#FFFFFF', fontSize: 29, fontWeight: '900' }, name: { color: colors.ink, fontSize: 17, fontWeight: '900' }, caption: { color: colors.muted, fontSize: 12 },
  menu: { gap: 4 }, item: { minHeight: 67, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderColor: colors.line },
  icon: { fontSize: 20, width: 34, textAlign: 'center' }, itemTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  description: { color: colors.muted, fontSize: 11 }, arrow: { color: colors.muted, fontSize: 24 }, version: { textAlign: 'center', color: colors.muted, fontSize: 11, padding: 12 },
  authHint: { color: colors.muted, fontSize: 11, lineHeight: 16, textAlign: 'center', maxWidth: 260 },
});
