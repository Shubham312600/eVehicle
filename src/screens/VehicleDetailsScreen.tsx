import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { VehicleRecord } from '../data/types';
import { MockNotice, PrimaryButton, SectionTitle, Surface, ValueRow, commonStyles } from '../components/ui';
import { colors } from '../theme';

export function VehicleDetailsScreen({ vehicle, isSaved, onSave, onChallans, onBack }: {
  vehicle: VehicleRecord; isSaved: boolean; onSave: () => void; onChallans: () => void; onBack: () => void;
}) {
  const details = [vehicle.manufacturingYear, vehicle.manufacturer, vehicle.model].filter(Boolean).join(' ') || 'Vehicle details unavailable';
  const value = (item: string | null) => item ?? 'Not provided';
  return (
    <ScrollView contentContainerStyle={commonStyles.scrollContent} showsVerticalScrollIndicator={false}>
      <View style={styles.topRow}><Text style={styles.back} onPress={onBack}>‹  Back</Text><Text style={[styles.sampleTag, !vehicle.isMock && styles.liveTag]}>{vehicle.isMock ? 'SAMPLE' : 'LIVE'}</Text></View>
      <View style={styles.vehicleHero}>
        <View style={styles.carIcon}><Text style={{ fontSize: 27 }}>🚗</Text></View>
        <Text style={styles.registration}>{vehicle.registration}</Text>
        <Text style={styles.model}>{details}</Text>
        <View style={styles.activePill}><Text style={styles.activeText}>●  {value(vehicle.registrationStatus)}</Text></View>
      </View>
      {vehicle.isMock
        ? <MockNotice>{'SAMPLE RECORD • ' + vehicle.dataSource.toUpperCase() + ' • NOT AN OFFICIAL VEHICLE RECORD'}</MockNotice>
        : <MockNotice>{'LIVE DATA • ' + vehicle.dataSource.toUpperCase() + ' • ' + new Date(vehicle.lastFetchedAt).toLocaleString()}</MockNotice>}
      <View style={styles.actionRow}>
        <PrimaryButton title={isSaved ? 'Saved to garage ✓' : 'Save to garage'} onPress={onSave} compact />
        <Text onPress={onChallans} style={styles.challanLink}>Check challans  ›</Text>
      </View>
      <Surface>
        <SectionTitle title="Vehicle overview" />
        <ValueRow label="Vehicle class" value={value(vehicle.vehicleClass)} />
        <ValueRow label="Fuel" value={value(vehicle.fuelType)} />
        <ValueRow label="Registration date" value={value(vehicle.registrationDate)} />
        <ValueRow label="Registration office" value={value(vehicle.rtoName)} />
      </Surface>
      <Surface>
        <SectionTitle title="Document validity" />
        <ValueRow label="Insurance valid until" value={value(vehicle.insuranceValidUntil)} />
        <ValueRow label="PUC valid until" value={value(vehicle.pucValidUntil)} />
        <ValueRow label="Fitness valid until" value={value(vehicle.fitnessValidUntil)} />
      </Surface>
      <Text style={styles.privacy}>{vehicle.isMock ? 'All values above are invented sample data.' : 'Only provider fields in this screen are retained for display; owner identity and contact fields are discarded.'}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  topRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { color: colors.blue, fontWeight: '800', fontSize: 14 },
  sampleTag: { color: colors.amber, fontSize: 10, fontWeight: '900', backgroundColor: colors.amberSoft, paddingVertical: 6, paddingHorizontal: 9, borderRadius: 20, overflow: 'hidden' },
  liveTag: { color: colors.green, backgroundColor: colors.greenSoft },
  vehicleHero: { alignItems: 'center', gap: 7, paddingVertical: 18, backgroundColor: colors.surface, borderRadius: 22, borderWidth: 1, borderColor: colors.line },
  carIcon: { width: 62, height: 62, borderRadius: 20, backgroundColor: colors.blueSoft, justifyContent: 'center', alignItems: 'center' },
  registration: { color: colors.ink, fontSize: 24, fontWeight: '900', letterSpacing: 1.4, marginTop: 2 },
  model: { color: colors.muted, fontSize: 13 },
  activePill: { backgroundColor: colors.greenSoft, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6, marginTop: 3 },
  activeText: { color: colors.green, fontSize: 11, fontWeight: '800' },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  challanLink: { color: colors.blue, fontWeight: '800', fontSize: 13 },
  privacy: { textAlign: 'center', color: colors.muted, fontSize: 11, lineHeight: 16, paddingHorizontal: 14 },
});
