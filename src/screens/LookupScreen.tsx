import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ConsentToggle, MockNotice, PrimaryButton, RegistrationInput, SecondaryButton, Surface, commonStyles } from '../components/ui';
import { colors } from '../theme';
import { localSampleMode, vehicleProvider } from '../data/vehicleProvider';

export function LookupScreen({ onSearch, onBack }: { onSearch: (registration: string, consentGranted: boolean) => Promise<void>; onBack: () => void }) {
  const [registration, setRegistration] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [consentGranted, setConsentGranted] = useState(false);
  const submit = async () => {
    setError(''); setBusy(true);
    try { await onSearch(registration, consentGranted); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load this sample.'); }
    finally { setBusy(false); }
  };

  return (
    <ScrollView contentContainerStyle={commonStyles.scrollContent} keyboardShouldPersistTaps="handled">
      <Text style={commonStyles.title}>Vehicle registration</Text>
      <Text style={commonStyles.body}>Enter a registration number to open the available vehicle information.</Text>
      {vehicleProvider.requiresConsent ? <MockNotice>LOOKUP REQUEST • SOURCE AND SAMPLE STATUS ARE SHOWN ON THE RESULT</MockNotice> : <MockNotice />}
      <Surface style={styles.form}>
        <Text style={styles.label}>Registration number</Text>
        <RegistrationInput value={registration} onChangeText={setRegistration} onSubmit={submit} />
        {vehicleProvider.requiresConsent ? <ConsentToggle checked={consentGranted} onToggle={() => setConsentGranted((value) => !value)} /> : null}
        <PrimaryButton title={busy ? 'Checking…' : 'View vehicle details'} onPress={submit} disabled={busy || (vehicleProvider.requiresConsent && !consentGranted)} />
        {error ? <Text style={commonStyles.error}>{error}</Text> : null}
        {localSampleMode ? <View style={styles.sampleRow}>
          <Text style={styles.sampleText}>Use the fictional sample</Text>
          <SecondaryButton title="XX00XX0000" onPress={() => setRegistration('XX00XX0000')} />
        </View> : null}
      </Surface>
      <Surface style={styles.tip}>
        <Text style={styles.tipIcon}>🔒</Text>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.tipTitle}>Privacy by design</Text>
          <Text style={commonStyles.body}>{vehicleProvider.requiresConsent ? 'The backend sends the number to its selected provider. A provider may return personal details and may charge the service operator. This app does not save the lookup; provider processing follows its own terms.' : 'This preview has no connection to vehicle databases. Only the fictional sample number returns a result.'}</Text>
        </View>
      </Surface>
      <SecondaryButton title="Back" onPress={onBack} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 }, label: { color: colors.ink, fontWeight: '800', fontSize: 14 },
  sampleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  sampleText: { color: colors.muted, fontSize: 12, flex: 1 }, tip: { flexDirection: 'row', gap: 12, backgroundColor: '#FBFCFE' },
  tipIcon: { fontSize: 22 }, tipTitle: { fontSize: 14, color: colors.ink, fontWeight: '800' },
});
