import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { VehicleRecord } from '../data/types';
import { MockNotice, PrimaryButton, SectionTitle, Surface, commonStyles } from '../components/ui';
import { colors } from '../theme';

export function GarageScreen({ vehicles, onSelect, onAdd, onBack }: { vehicles: VehicleRecord[]; onSelect: (vehicle: VehicleRecord) => void; onAdd: () => void; onBack: () => void }) {
  return (
    <ScrollView contentContainerStyle={commonStyles.scrollContent}>
      <Text style={styles.back} onPress={onBack}>‹  Home</Text>
      <Text style={commonStyles.title}>My garage</Text>
      <Text style={commonStyles.body}>Your locally saved vehicles appear here.</Text>
      <MockNotice>GARAGE PREVIEW • SAVED ONLY IN THIS APP SESSION</MockNotice>
      {vehicles.length ? vehicles.map((vehicle) => (
        <Surface key={vehicle.registration} style={styles.vehicle}>
          <View style={styles.carIcon}><Text style={{ fontSize: 21 }}>🚘</Text></View>
          <View style={{ flex: 1, gap: 4 }}><Text style={styles.plate}>{vehicle.registration}</Text><Text style={styles.model}>{[vehicle.manufacturingYear, vehicle.manufacturer, vehicle.model].filter(Boolean).join(' ') || 'Vehicle details'}</Text><Text style={styles.label}>{vehicle.isMock ? 'Sample record' : `Live · ${vehicle.dataSource}`}</Text></View>
          <Text onPress={() => onSelect(vehicle)} style={styles.open}>Open ›</Text>
        </Surface>
      )) : <Surface style={styles.empty}>
        <Text style={styles.emptyIcon}>🚗</Text><Text style={styles.emptyTitle}>Your garage is empty</Text>
        <Text style={[commonStyles.body, { textAlign: 'center' }]}>Look up the fictional sample vehicle and save it here.</Text>
        <PrimaryButton title="Add a sample vehicle" onPress={onAdd} compact />
      </Surface>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  back: { color: colors.blue, fontSize: 14, fontWeight: '800', paddingVertical: 4 },
  vehicle: { flexDirection: 'row', alignItems: 'center', gap: 12 }, carIcon: { width: 50, height: 50, borderRadius: 16, backgroundColor: colors.blueSoft, alignItems: 'center', justifyContent: 'center' },
  plate: { color: colors.ink, fontSize: 15, fontWeight: '900', letterSpacing: 0.6 }, model: { color: colors.muted, fontSize: 12 },
  label: { color: colors.amber, fontSize: 10, fontWeight: '800' }, open: { color: colors.blue, fontSize: 12, fontWeight: '800' },
  empty: { minHeight: 230, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 20 }, emptyIcon: { fontSize: 34 },
  emptyTitle: { color: colors.ink, fontWeight: '900', fontSize: 17 },
});
