import { MockVehicleProvider } from './mockVehicleProvider';
import { BackendVehicleProvider } from './backendVehicleProvider';
import { resolveProviderMode } from './providerMode';
import type { VehicleProvider } from './types';

const developmentBuild = __DEV__;
const selectedMode = resolveProviderMode(process.env.EXPO_PUBLIC_DATA_PROVIDER, developmentBuild);
const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim() || undefined;

export const vehicleProvider: VehicleProvider = selectedMode === 'backend'
  ? new BackendVehicleProvider(apiBaseUrl, undefined, developmentBuild)
  : selectedMode === 'mock'
    ? new MockVehicleProvider()
    : new MockVehicleProvider();

export const localSampleMode = selectedMode === 'mock';
export const backendBaseUrlConfigured = Boolean(apiBaseUrl);
