import { useEffect, useMemo, useState } from 'react';
import { SafeAreaView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { vehicleProvider } from './src/data/vehicleProvider';
import type { FeatureId, VehicleRecord } from './src/data/types';
import { colors } from './src/theme';
import { ChallanScreen } from './src/screens/ChallanScreen';
import { FeatureScreen } from './src/screens/FeatureScreen';
import { GarageScreen } from './src/screens/GarageScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LookupScreen } from './src/screens/LookupScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { ServicesScreen } from './src/screens/ServicesScreen';
import { VehicleDetailsScreen } from './src/screens/VehicleDetailsScreen';
import { ScreenHeader } from './src/components/ui';
import { installAccessTokenReader } from './src/auth/session';
import { useVehicleAuth } from './src/auth/useVehicleAuth';

type Screen = 'home' | 'lookup' | 'challan' | 'vehicle' | 'services' | 'feature' | 'garage' | 'profile';

export default function App() {
  const auth = useVehicleAuth();
  const [screen, setScreen] = useState<Screen>('home');
  const [featureId, setFeatureId] = useState<Exclude<FeatureId, 'rc' | 'challan'>>('fastag');
  const [vehicle, setVehicle] = useState<VehicleRecord | null>(null);
  const [saved, setSaved] = useState<VehicleRecord[]>([]);

  useEffect(() => { installAccessTokenReader(auth.getAccessToken); }, [auth.getAccessToken]);

  const openFeature = (id: FeatureId) => {
    if (id === 'rc') { setScreen('lookup'); return; }
    if (id === 'challan') { setScreen('challan'); return; }
    setFeatureId(id);
    setScreen('feature');
  };

  const searchVehicle = async (registration: string, consentGranted = false) => {
    const result = await vehicleProvider.searchVehicle(registration, consentGranted);
    setVehicle(result.data);
    setScreen('vehicle');
  };

  const openGarageVehicle = (record: VehicleRecord) => {
    setVehicle(record);
    setScreen('vehicle');
  };

  const toggleSaved = () => {
    if (!vehicle) return;
    setSaved((current) => current.some((item) => item.registration === vehicle.registration)
      ? current.filter((item) => item.registration !== vehicle.registration)
      : [...current, vehicle]);
  };

  const isSaved = useMemo(() => Boolean(vehicle && saved.some((item) => item.registration === vehicle.registration)), [vehicle, saved]);
  const backHome = () => setScreen('home');

  let content;
  if (screen === 'home') {
    content = <HomeScreen onSearch={searchVehicle} onOpenFeature={openFeature} onOpenServices={() => setScreen('services')} onOpenGarage={() => setScreen('garage')} savedCount={saved.length} />;
  } else if (screen === 'lookup') {
    content = <><ScreenHeader title="RC details" subtitle="Vehicle registration lookup" onBack={backHome} /><LookupScreen onSearch={searchVehicle} onBack={backHome} /></>;
  } else if (screen === 'challan') {
    content = <ChallanScreen onBack={backHome} />;
  } else if (screen === 'vehicle' && vehicle) {
    content = <VehicleDetailsScreen vehicle={vehicle} isSaved={isSaved} onSave={toggleSaved} onChallans={() => setScreen('challan')} onBack={backHome} />;
  } else if (screen === 'services') {
    content = <ServicesScreen onSelect={openFeature} onBack={backHome} />;
  } else if (screen === 'feature') {
    content = <FeatureScreen featureId={featureId} onLookup={() => setScreen('lookup')} onBack={backHome} />;
  } else if (screen === 'garage') {
    content = <GarageScreen vehicles={saved} onSelect={openGarageVehicle} onAdd={() => setScreen('lookup')} onBack={backHome} />;
  } else if (screen === 'profile') {
    content = <ProfileScreen onBack={backHome} authConfigured={auth.configured} signedIn={auth.signedIn} busy={auth.busy} error={auth.error} onSignIn={auth.signIn} onSignOut={auth.signOut} />;
  } else {
    content = <HomeScreen onSearch={searchVehicle} onOpenFeature={openFeature} onOpenServices={() => setScreen('services')} onOpenGarage={() => setScreen('garage')} savedCount={saved.length} />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.app}>{content}</View>
      <View style={styles.tabBar}>
        <Tab icon="⌂" label="Home" active={screen === 'home'} onPress={() => setScreen('home')} />
        <Tab icon="🚘" label="Garage" active={screen === 'garage'} onPress={() => setScreen('garage')} />
        <Tab icon="▦" label="Services" active={screen === 'services' || screen === 'feature' || screen === 'lookup' || screen === 'challan'} onPress={() => setScreen('services')} />
        <Tab icon="◉" label="Profile" active={screen === 'profile'} onPress={() => setScreen('profile')} />
      </View>
    </SafeAreaView>
  );
}

function Tab({ icon, label, active, onPress }: { icon: string; label: string; active: boolean; onPress: () => void }) {
  return (
    <Text accessibilityRole="button" onPress={onPress} style={[styles.tab, active && styles.tabActive]}>
      <Text style={[styles.tabIcon, active && styles.tabActive]}>{icon}</Text>{'\n'}
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  app: { flex: 1 },
  tabBar: { minHeight: 61, flexDirection: 'row', backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 8, paddingTop: 7, paddingBottom: 3 },
  tab: { flex: 1, color: colors.muted, fontSize: 11, textAlign: 'center', lineHeight: 18 },
  tabActive: { color: colors.blue },
  tabIcon: { color: colors.muted, fontSize: 18, lineHeight: 24, textAlign: 'center' },
  tabLabel: { color: colors.muted, fontSize: 10, fontWeight: '700', textAlign: 'center', lineHeight: 15 },
  tabLabelActive: { color: colors.blue },
});
