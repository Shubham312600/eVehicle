import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { features } from '../data/features';
import type { FeatureId } from '../data/types';
import { MockNotice, PrimaryButton, ScreenHeader, SectionTitle, Surface, commonStyles } from '../components/ui';
import { colors, spacing } from '../theme';

type FeatureContent = { intro: string; bullets: string[]; action: string; icon: string };

const content: Record<Exclude<FeatureId, 'rc' | 'challan'>, FeatureContent> = {
  fastag: { icon: '🏷️', intro: 'A place to understand tag status, balances and recharge options.', bullets: ['View the provider details needed before a recharge', 'Keep a reminder for a low balance', 'Check supported issuers when an approved data source is connected'], action: 'Add a FASTag account later' },
  insurance: { icon: '🛡️', intro: 'Review the basics of vehicle cover and renewal timing.', bullets: ['See the policy end date from a saved record', 'Compare cover types in a future connected version', 'Continue to an insurer only through an approved provider'], action: 'Open vehicle lookup' },
  history: { icon: '📋', intro: 'A vehicle history report preview for an owner-authorized report.', bullets: ['Review service and inspection sections', 'Show data only after the vehicle owner gives permission', 'Connect a report provider when its approved API is available'], action: 'Choose a sample vehicle' },
  rto: { icon: '🏢', intro: 'Find registration office information and helpful RTO references.', bullets: ['Browse office details by location', 'Review registration service guidance', 'Connect verified office data in a later version'], action: 'Open RTO directory preview' },
  resale: { icon: '↗️', intro: 'A guided estimate page for planning a vehicle sale.', bullets: ['Add model year and condition details', 'See how mileage and condition affect an estimate', 'Treat all future values as estimates, not offers'], action: 'Start a sample estimate' },
  fuel: { icon: '⛽', intro: 'A compact view for local fuel price information.', bullets: ['Choose a city and fuel type', 'See the date and source alongside every price', 'Connect a verified price feed later'], action: 'Choose a city' },
  compare: { icon: '⚖️', intro: 'Compare two vehicles side by side.', bullets: ['Review price, fuel, body style and key specs', 'Save a shortlist for later', 'Use verified manufacturer data when connected'], action: 'Add vehicles to compare' },
  licence: { icon: '🪪', intro: 'Driving licence service guidance, organized in one place.', bullets: ['Understand common application steps', 'Find the official transport portal for your state', 'A licence lookup is not enabled in this build'], action: 'View application guide' },
  'used-cars': { icon: '🚙', intro: 'A starter page for browsing used car listings.', bullets: ['Filter by budget, location and body style', 'See seller and inspection details in a connected version', 'No listings or sellers are loaded in this preview'], action: 'Browse sample filters' },
  service: { icon: '🔧', intro: 'Keep a simple view of servicing and maintenance history.', bullets: ['Add service dates and odometer readings', 'Set reminders for upcoming maintenance', 'Imported history will need your permission'], action: 'Open service log preview' },
};

export function FeatureScreen({ featureId, onLookup, onBack }: { featureId: Exclude<FeatureId, 'rc' | 'challan'>; onLookup: () => void; onBack: () => void }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const feature = features.find((entry) => entry.id === featureId)!;
  const details = content[featureId];
  const needsVehicle = ['insurance', 'history', 'resale', 'service'].includes(featureId);
  return (
    <>
      <ScreenHeader title={feature.title} subtitle="Service preview" onBack={onBack} />
      <ScrollView contentContainerStyle={commonStyles.scrollContent}>
        <MockNotice />
        <View style={[styles.banner, { backgroundColor: feature.tint }]}>
          <Text style={styles.icon}>{details.icon}</Text>
          <Text style={styles.title}>{feature.title}</Text>
          <Text style={styles.intro}>{details.intro}</Text>
        </View>
        <Surface style={styles.info}>
          <SectionTitle title="What this section will include" />
          {details.bullets.map((bullet) => <View key={bullet} style={styles.bullet}><Text style={styles.check}>✓</Text><Text style={styles.bulletText}>{bullet}</Text></View>)}
        </Surface>
        <View style={styles.note}><Text style={styles.noteTitle}>Preview only</Text><Text style={styles.noteText}>No live listings, quotes, prices, accounts, reminders, or external lookups are loaded by this build.</Text></View>
        <PrimaryButton title={needsVehicle ? details.action : 'Show local preview'} onPress={needsVehicle ? onLookup : () => setPreviewOpen(true)} />
        {previewOpen ? <Surface style={styles.preview}>
          <Text style={styles.previewTitle}>{feature.title} preview</Text>
          <Text style={styles.noteText}>This section is ready for a future approved data source. No request was sent and no external data was loaded.</Text>
        </Surface> : null}
        <Text onPress={onBack} style={styles.backText}>Back to services</Text>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  banner: { padding: spacing.lg, borderRadius: 22, alignItems: 'flex-start', gap: 9 }, icon: { fontSize: 34 },
  title: { color: colors.ink, fontSize: 23, fontWeight: '900' }, intro: { color: colors.slate, fontSize: 14, lineHeight: 21 },
  info: { gap: 13 }, bullet: { flexDirection: 'row', gap: 10 }, check: { color: colors.green, fontWeight: '900', fontSize: 15 },
  bulletText: { color: colors.slate, fontSize: 13, lineHeight: 19, flex: 1 },
  note: { borderLeftWidth: 3, borderLeftColor: colors.blue, paddingHorizontal: 12, paddingVertical: 6, gap: 4 },
  noteTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' }, noteText: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  preview: { gap: 6, borderColor: colors.blue, backgroundColor: '#F8FAFF' },
  previewTitle: { color: colors.blueDark, fontSize: 14, fontWeight: '900' },
  backText: { color: colors.blue, textAlign: 'center', fontSize: 13, fontWeight: '800', paddingVertical: 8 },
});
