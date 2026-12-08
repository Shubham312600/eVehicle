import { MockVehicleProvider } from './mockVehicleProvider';
import { BackendVehicleProvider } from './backendVehicleProvider';
import { resolveProviderMode } from './providerMode';
import type { VehicleProvider } from './types';

const developmentBuild = __DEV__;
const selectedMode = resolveProviderMode(process.env.EXPO_PUBLIC_DATA_PROVIDER, developmentBuild);

if (selectedMode === 'backend') {
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!baseUrl) throw new Error('Set EXPO_PUBLIC_API_BASE_URL to use the vehicle backend.');
}

export const vehicleProvider: VehicleProvider = selectedMode === 'backend'
  ? new BackendVehicleProvider(process.env.EXPO_PUBLIC_API_BASE_URL!, undefined, developmentBuild)
  : selectedMode === 'mock'
    ? new MockVehicleProvider()
    : new MockVehicleProvider();

export const localSampleMode = selectedMode === 'mock';
