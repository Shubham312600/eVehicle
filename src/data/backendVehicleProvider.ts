import { getAccessToken } from '../auth/session';
import type { ChallanRecord, ProviderResult, VehicleDataSource, VehicleProvider, VehicleRecord } from './types';
import { assertMockResponseAllowed } from './providerMode';

type BackendVehicleData = {
  registrationNumber?: unknown; manufacturer?: unknown; model?: unknown; manufacturingYear?: unknown; fuelType?: unknown;
  vehicleClass?: unknown; registrationDate?: unknown; rtoName?: unknown; registrationStatus?: unknown;
  insuranceValidUntil?: unknown; pucValidUntil?: unknown; fitnessValidUntil?: unknown; dataSource?: unknown;
  lastFetchedAt?: unknown; isMock?: unknown;
};
type BackendErrorBody = { data?: BackendVehicleData; error?: { code?: string; message?: string; requestId?: string } };

export class BackendVehicleProvider implements VehicleProvider {
  readonly requiresConsent = true;
  constructor(private readonly baseUrl: string | undefined, private readonly tokenReader = getAccessToken, private readonly developmentBuild = __DEV__) {}

  async searchVehicle(registration: string, consentGranted = false): Promise<ProviderResult<VehicleRecord>> {
    if (!consentGranted) throw new Error('Confirm that you own this vehicle or have the owner’s permission before lookup.');
    if (!this.baseUrl) throw new Error('Vehicle lookup is not configured in this build. Set the backend URL and rebuild the app. No registration number was sent.');
    const token = await this.tokenReader();
    if (!token) throw new Error('Sign-in is not connected yet. No registration number was sent.');
    let response: Response;
    try {
      response = await fetch(new URL('/api/v1/vehicle/lookup', this.baseUrl), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          registrationNumber: registration,
          consent: { granted: true, noticeVersion: 'vehicle-lookup-v1', relationship: 'owner_or_authorized' },
        }),
      });
    } catch {
      throw new Error('Could not reach the vehicle service. Check your connection and try again.');
    }

    let payload: unknown;
    try { payload = await response.json(); }
    catch { throw new Error('The vehicle service returned an unreadable response.'); }
    const envelope = payload as BackendErrorBody;
    if (!response.ok) {
      const message = envelope.error?.message;
      throw new Error(message || `Vehicle lookup failed (${response.status}).`);
    }
    const data = envelope.data;
    if (!data || typeof data.registrationNumber !== 'string' || typeof data.isMock !== 'boolean' || typeof data.dataSource !== 'string') {
      throw new Error('The vehicle service returned an incomplete response.');
    }
    const allowedSources: VehicleDataSource[] = ['mock', 'stampmitra_sandbox', 'stampmitra', 'hyperverge'];
    const sourceIsMock = data.dataSource === 'mock' || data.dataSource === 'stampmitra_sandbox';
    if (!allowedSources.includes(data.dataSource as VehicleDataSource) || sourceIsMock !== data.isMock) {
      throw new Error('The vehicle service returned inconsistent source metadata.');
    }
    assertMockResponseAllowed(data.isMock, this.developmentBuild);

    const vehicle: VehicleRecord = {
      registration: data.registrationNumber,
      manufacturer: typeof data.manufacturer === 'string' ? data.manufacturer : null,
      model: typeof data.model === 'string' ? data.model : null,
      manufacturingYear: typeof data.manufacturingYear === 'string' ? data.manufacturingYear : null,
      fuelType: typeof data.fuelType === 'string' ? data.fuelType : null,
      vehicleClass: typeof data.vehicleClass === 'string' ? data.vehicleClass : null,
      registrationDate: typeof data.registrationDate === 'string' ? data.registrationDate : null,
      rtoName: typeof data.rtoName === 'string' ? data.rtoName : null,
      registrationStatus: typeof data.registrationStatus === 'string' ? data.registrationStatus : null,
      insuranceValidUntil: typeof data.insuranceValidUntil === 'string' ? data.insuranceValidUntil : null,
      pucValidUntil: typeof data.pucValidUntil === 'string' ? data.pucValidUntil : null,
      fitnessValidUntil: typeof data.fitnessValidUntil === 'string' ? data.fitnessValidUntil : null,
      dataSource: data.dataSource as VehicleDataSource,
      lastFetchedAt: typeof data.lastFetchedAt === 'string' ? data.lastFetchedAt : new Date().toISOString(),
      isMock: data.isMock,
    };
    return {
      data: vehicle,
      notice: vehicle.isMock ? 'Development sample only; not an official vehicle record.' : `Live data returned by ${vehicle.dataSource}.`,
      source: vehicle.isMock ? 'mock' : 'live',
    };
  }

  async searchChallans(_registration: string): Promise<ProviderResult<ChallanRecord[]>> {
    throw new Error('Challan data is not available from the configured vehicle provider.');
  }
}
