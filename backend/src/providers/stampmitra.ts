import type { ProviderId, VehicleDetails } from '../domain/vehicle.js';
import { normalizeRegistration } from '../domain/vehicle.js';
import { ProviderError, isObject, mapHttpFailure, readText, type VehicleDataProvider } from './provider.js';

const ENDPOINT = 'https://api-b2b.stampmitra.in/v1/verify/rc';

export class StampMitraProvider implements VehicleDataProvider {
  readonly id: ProviderId = 'stampmitra';
  readonly name = 'StampMitra Vehicle RC';
  readonly isMock: boolean;
  readonly dataSource: 'stampmitra' | 'stampmitra_sandbox';
  constructor(private readonly apiKey: string) {
    this.isMock = apiKey.trim().startsWith('sk_test_');
    this.dataSource = this.isMock ? 'stampmitra_sandbox' : 'stampmitra';
  }
  isConfigured() { return this.apiKey.trim().length > 0; }

  async lookup(registrationNumber: string, signal: AbortSignal): Promise<VehicleDetails | null> {
    let response: Response;
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ vehicleNumber: registrationNumber }),
        signal,
      });
    } catch (error) {
      if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        throw new ProviderError(this.id, 'timeout', 'Provider request timed out.', true);
      }
      throw new ProviderError(this.id, 'unavailable', 'Could not reach the vehicle provider.', true);
    }

    let payload: unknown;
    try { payload = await response.json(); }
    catch { throw new ProviderError(this.id, 'malformed_response', 'Provider returned invalid JSON.', true); }
    if (!response.ok) throw mapHttpFailure(this.id, response.status, response.headers.get('retry-after'));
    if (!isObject(payload)) throw new ProviderError(this.id, 'malformed_response', 'Provider returned an unexpected response.', true);
    if (payload.error !== undefined) {
      const error = isObject(payload.error) ? payload.error : {};
      const code = readText(error, 'code');
      if (code === 'BAD_REQUEST') throw new ProviderError(this.id, 'invalid_input', 'Provider rejected the registration format.');
      if (code === 'UNAUTHORIZED' || code === 'FORBIDDEN') throw new ProviderError(this.id, 'authentication', 'Provider authentication or permission failed.');
      if (code === 'TOO_MANY_REQUESTS' || code?.includes('RATE_LIMIT')) throw new ProviderError(this.id, 'rate_limited', 'Provider rate limit reached.', true);
      if (code === 'PAYMENT_REQUIRED') throw new ProviderError(this.id, 'unavailable', 'Provider account needs attention.');
      throw new ProviderError(this.id, 'unavailable', 'Provider could not complete the lookup.', true);
    }

    if (payload.found === false || payload.valid === false) return null;
    const returnedRegistration = readText(payload, 'regNo');
    if (returnedRegistration && normalizeRegistration(returnedRegistration) !== registrationNumber) {
      throw new ProviderError(this.id, 'malformed_response', 'Provider returned a different registration number.');
    }
    if (!returnedRegistration && !readText(payload, 'registrationStatus') && !readText(payload, 'rcStatus')) {
      throw new ProviderError(this.id, 'malformed_response', 'Provider response did not contain vehicle status.');
    }

    return {
      registrationNumber,
      registrationDate: readText(payload, 'registrationDate'),
      manufacturer: readText(payload, 'vehicleManufacturerName'),
      model: readText(payload, 'model'),
      manufacturingYear: null,
      fuelType: null,
      vehicleClass: readText(payload, 'vehicleClass'),
      rtoName: null,
      registrationStatus: [readText(payload, 'registrationStatus'), readText(payload, 'rcStatus')].filter(Boolean).join(' · ') || null,
      insuranceValidUntil: readText(payload, 'insuranceUpto'),
      pucValidUntil: null,
      fitnessValidUntil: null,
      dataSource: this.dataSource,
      lastFetchedAt: new Date().toISOString(),
      isMock: this.isMock,
    };
  }
}

export { ENDPOINT as STAMPMITRA_RC_ENDPOINT };
