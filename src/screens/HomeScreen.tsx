import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { FeatureId } from '../data/types';
import { features } from '../data/features';
import { backendBaseUrlConfigured, localSampleMode, vehicleProvider } from '../data/vehicleProvider';
import { colors, spacing } from '../theme';
import { ConsentToggle, FeatureTile, MockNotice, PrimaryButton, RegistrationInput, SectionTitle, Surface, commonStyles } from '../components/ui';

export function HomeScreen({ onSearch, onOpenFeature, onOpenServices, onOpenGarage, savedCount }: {
  onSearch: (registration: string, consentGranted: boolean) => Promise<void>;
  onOpenFeature: (feature: FeatureId) => void;
  onOpenServices: () => void;
  onOpenGarage: () => void;
  savedCount: number;
}) {
  const [registration, setRegistration] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [consentGranted, setConsentGranted] = useState(false);

  const submit = async () => {
    setError('');
    setBusy(true);
    try { await onSearch(registration, consentGranted); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load this sample.'); }
    finally { setBusy(false); }
  };

  return (
    <ScrollView contentContainerStyle={commonStyles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.topLine}>
        <View style={styles.brandMark}><Text style={styles.brandGlyph}>V</Text></View>
        <View style={{ flex: 1 }}><Text style={styles.brandName}>VehicleInfo</Text><Text style={styles.brandTag}>Everything for your vehicle</Text></View>
        <Text style={styles.mockChip}>{localSampleMode ? 'DEMO' : backendBaseUrlConfigured ? 'API SET' : 'SETUP'}</Text>
      </View>

      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>VEHICLE SERVICES, IN ONE PLACE</Text>
        <Text style={styles.heroTitle}>Know your vehicle.{ '\n' }Make the next move.</Text>
        <Text style={styles.heroCopy}>Explore registration details, challan examples and helpful vehicle services.</Text>
        <View style={styles.searchPanel}>
          <Text style={styles.searchTitle}>Look up a vehicle</Text>
          <RegistrationInput value={registration} onChangeText={setRegistration} onSubmit={submit} />
          {vehicleProvider.requiresConsent ? <ConsentToggle checked={consentGranted} onToggle={() => setConsentGranted((value) => !value)} /> : null}
          <PrimaryButton title={busy ? 'Checking…' : vehicleProvider.requiresConsent ? 'Request vehicle details  →' : 'Search sample vehicle  →'} onPress={submit} disabled={busy || (vehicleProvider.requiresConsent && !consentGranted)} />
          {localSampleMode ? <Text style={styles.example}>Try the sample number: <Text style={styles.examplePlate} onPress={() => setRegistration('XX00XX0000')}>XX00XX0000</Text></Text> : null}
          {error ? <Text style={commonStyles.error}>{error}</Text> : null}
        </View>
      </View>

      {localSampleMode
        ? <MockNotice />
        : <MockNotice>{backendBaseUrlConfigured ? 'BACKEND URL SET • SIGN-IN AND AUTHORIZED PROVIDER ACCESS ARE STILL REQUIRED' : 'BACKEND NOT CONFIGURED • VEHICLE LOOKUPS ARE UNAVAILABLE'}</MockNotice>}

      <View style={styles.sectionHead}><SectionTitle title="Popular services" action="See all" onAction={onOpenServices} /></View>
      <Surface style={styles.featureCard}>
        <View style={styles.featureGrid}>
          {features.slice(0, 8).map((feature) => <FeatureTile key={feature.id} feature={feature} onPress={() => onOpenFeature(feature.id)} />)}
        </View>
      </Surface>

      <View style={styles.sectionHead}><SectionTitle title="Your garage" action="Open garage" onAction={onOpenGarage} /></View>
      <Surface style={styles.garageCard}>
        <View style={styles.garageIcon}><Text style={{ fontSize: 23 }}>🚗</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.garageTitle}>{savedCount ? `${savedCount} saved vehicle${savedCount === 1 ? '' : 's'}` : 'Keep your vehicles together'}</Text>
          <Text style={styles.garageCopy}>{savedCount ? 'View sample vehicles saved on this device.' : 'Save a vehicle from its details screen to see it here.'}</Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </Surface>
      <View style={styles.footer}><Text style={styles.footerText}>{localSampleMode
        ? 'This development preview uses invented data and does not contact government or payment services.'
        : 'Vehicle lookup requires a configured backend, identity provider, and authorized data provider.'}</Text></View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  topLine: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 2 },
  brandMark: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  brandGlyph: { color: '#FFFFFF', fontWeight: '900', fontSize: 23 },
  brandName: { fontSize: 17, fontWeight: '900', color: colors.ink },
  brandTag: { marginTop: 2, fontSize: 11, color: colors.muted },
  mockChip: { color: colors.amber, backgroundColor: colors.amberSoft, fontSize: 10, fontWeight: '900', paddingHorizontal: 9, paddingVertical: 6, overflow: 'hidden', borderRadius: 20 },
  hero: { backgroundColor: colors.slate, borderRadius: 24, padding: spacing.md, paddingTop: 21, gap: 9, overflow: 'hidden' },
  heroEyebrow: { color: '#BFD0EE', fontSize: 10, letterSpacing: 1.2, fontWeight: '800' },
  heroTitle: { color: '#FFFFFF', fontSize: 27, lineHeight: 32, fontWeight: '900' },
  heroCopy: { color: '#D7E1F2', fontSize: 13, lineHeight: 19, marginBottom: 5 },
  searchPanel: { padding: 13, gap: 10, borderRadius: 18, backgroundColor: '#FFFFFF' },
  searchTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  example: { fontSize: 11, color: colors.muted, marginTop: 1 },
  examplePlate: { color: colors.blue, fontWeight: '900' },
  featureCard: { paddingHorizontal: 7, paddingVertical: 12 },
  featureGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', rowGap: 8 },
  sectionHead: { marginTop: 1 },
  garageCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  garageIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blueSoft },
  garageTitle: { fontWeight: '800', color: colors.ink, fontSize: 14 },
  garageCopy: { color: colors.muted, marginTop: 4, fontSize: 12, lineHeight: 17 },
  chevron: { fontSize: 25, color: colors.muted },
  footer: { alignItems: 'center', paddingTop: 3 },
  footerText: { maxWidth: 290, color: colors.muted, fontSize: 10, lineHeight: 15, textAlign: 'center' },
});
