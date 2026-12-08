import type { ProviderId, VehicleDetails } from '../domain/vehicle.js';
import { ProviderError, type VehicleDataProvider } from './provider.js';

export class MockVehicleProvider implements VehicleDataProvider {
  readonly id: ProviderId = 'mock';
  readonly name = 'Synthetic development sample';
  readonly dataSource = 'mock' as const;
  readonly isMock = true;
  isConfigured() { return true; }

  async lookup(registrationNumber: string, signal: AbortSignal): Promise<VehicleDetails | null> {
    if (signal.aborted) throw new ProviderError(this.id, 'timeout', 'Sample lookup timed out.', true);
    if (registrationNumber !== 'XX00XX0000') return null;
    return {
      registrationNumber,
      registrationDate: '2022-08-12', manufacturer: 'Demo Motors', model: 'City Hatchback', manufacturingYear: '2022',
      fuelType: 'Petrol', vehicleClass: 'Sample Motor Car', rtoName: 'Demo RTO (sample)', registrationStatus: 'Sample only',
      insuranceValidUntil: '2027-08-11', pucValidUntil: '2026-09-30', fitnessValidUntil: '2037-08-11',
      dataSource: this.dataSource, lastFetchedAt: new Date().toISOString(), isMock: this.isMock,
    };
  }
}
