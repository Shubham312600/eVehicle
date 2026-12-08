import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { FeatureId } from '../data/types';
import { features } from '../data/features';
import { FeatureTile, MockNotice, SectionTitle, Surface, commonStyles } from '../components/ui';
import { colors } from '../theme';

export function ServicesScreen({ onSelect, onBack }: { onSelect: (id: FeatureId) => void; onBack: () => void }) {
  return (
    <ScrollView contentContainerStyle={commonStyles.scrollContent}>
      <Text style={styles.back} onPress={onBack}>‹  Back</Text>
      <Text style={commonStyles.title}>Vehicle services</Text>
      <Text style={commonStyles.body}>A service directory inspired by the original app. Each item opens a local preview.</Text>
      <MockNotice />
      <Surface style={styles.list}>
        {features.map((feature, index) => (
          <View key={feature.id} style={[styles.item, index === features.length - 1 && styles.lastItem]}>
            <FeatureTile feature={feature} onPress={() => onSelect(feature.id)} />
            <View style={styles.copy}><Text style={styles.title}>{feature.title}</Text><Text style={styles.subtitle}>{feature.subtitle}</Text></View>
            <Text onPress={() => onSelect(feature.id)} style={styles.chevron}>›</Text>
          </View>
        ))}
      </Surface>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  back: { color: colors.blue, fontSize: 14, fontWeight: '800', paddingVertical: 4 },
  list: { paddingVertical: 4, paddingHorizontal: 10 },
  item: { minHeight: 75, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.line, gap: 10 },
  lastItem: { borderBottomWidth: 0 },
  copy: { flex: 1, gap: 4 }, title: { color: colors.ink, fontWeight: '800', fontSize: 14 },
  subtitle: { color: colors.muted, fontSize: 11 }, chevron: { color: colors.muted, fontSize: 25, paddingHorizontal: 5 },
});
