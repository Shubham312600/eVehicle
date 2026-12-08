import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ChallanRecord } from '../data/types';
import { vehicleProvider } from '../data/vehicleProvider';
import { MockNotice, PrimaryButton, RegistrationInput, ScreenHeader, Surface, commonStyles } from '../components/ui';
import { colors, spacing } from '../theme';

export function ChallanScreen({ onBack }: { onBack: () => void }) {
  const [registration, setRegistration] = useState('');
  const [items, setItems] = useState<ChallanRecord[] | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(''); setNotice(''); setItems(null); setBusy(true);
    try {
      const result = await vehicleProvider.searchChallans(registration);
      setItems(result.data); setNotice(result.notice);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load sample challans.'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <ScreenHeader title="Challan lookup" subtitle="Traffic challan sample screen" onBack={onBack} />
      <ScrollView contentContainerStyle={commonStyles.scrollContent} keyboardShouldPersistTaps="handled">
        <MockNotice />
        <Surface style={styles.form}>
          <Text style={styles.title}>Check challan examples</Text>
          <Text style={commonStyles.body}>Search only works for the fictional sample registration in this preview.</Text>
          <RegistrationInput value={registration} onChangeText={setRegistration} onSubmit={submit} />
          <PrimaryButton title={busy ? 'Loading sample…' : 'Search challans'} onPress={submit} disabled={busy} />
          {error ? <Text style={commonStyles.error}>{error}</Text> : null}
        </Surface>
        {items ? <>
          <View style={styles.resultHeading}><Text style={styles.title}>{items.length} sample records</Text><Text style={styles.sum}>₹{items.filter((x) => x.status === 'Pending').reduce((sum, x) => sum + x.amount, 0)} due</Text></View>
          <Text style={styles.noticeText}>{notice}</Text>
          {items.map((item) => <ChallanCard key={item.id} item={item} />)}
          <View style={styles.paymentNote}><Text style={styles.paymentTitle}>Payments are off in this build</Text><Text style={styles.paymentText}>No challan payment is collected or submitted. Live payment access needs a permitted provider and a reviewed payment integration.</Text></View>
        </> : null}
      </ScrollView>
    </>
  );
}

function ChallanCard({ item }: { item: ChallanRecord }) {
  const paid = item.status === 'Paid';
  return (
    <Surface style={styles.challanCard}>
      <View style={styles.row}><Text style={styles.challanId}>{item.id}</Text><Text style={[styles.status, paid ? styles.paid : styles.pending]}>{item.status.toUpperCase()}</Text></View>
      <Text style={styles.reason}>{item.reason}</Text>
      <Text style={styles.place}>{item.place}  ·  {item.date}</Text>
      <View style={styles.amountRow}><Text style={styles.amountLabel}>Amount</Text><Text style={styles.amount}>₹{item.amount}</Text></View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  form: { gap: 11 }, title: { fontSize: 19, fontWeight: '900', color: colors.ink },
  resultHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 3 },
  sum: { fontSize: 14, color: colors.amber, fontWeight: '800' }, noticeText: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  challanCard: { gap: 8 }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  challanId: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  status: { fontSize: 10, fontWeight: '900', paddingVertical: 5, paddingHorizontal: 8, borderRadius: 20, overflow: 'hidden' },
  paid: { color: colors.green, backgroundColor: colors.greenSoft }, pending: { color: colors.amber, backgroundColor: colors.amberSoft },
  reason: { color: colors.ink, fontWeight: '700', fontSize: 14 }, place: { color: colors.muted, fontSize: 11 },
  amountRow: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, marginTop: 1, flexDirection: 'row', justifyContent: 'space-between' },
  amountLabel: { color: colors.muted, fontSize: 12 }, amount: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  paymentNote: { backgroundColor: colors.blueSoft, padding: spacing.md, borderRadius: 16, gap: 5 },
  paymentTitle: { color: colors.blueDark, fontSize: 13, fontWeight: '900' }, paymentText: { color: colors.slate, fontSize: 12, lineHeight: 18 },
});
