import { randomUUID } from 'node:crypto';
import type { ProviderId, VehicleDetails } from '../domain/vehicle.js';
import { normalizeRegistration } from '../domain/vehicle.js';
import { ProviderError, isObject, mapHttpFailure, readText, type VehicleDataProvider } from './provider.js';

const ENDPOINT = 'https://ind-engine.thomas.hyperverge.co/v1/verifyRCAdvance';

export class HyperVergeProvider implements VehicleDataProvider {
  readonly id: ProviderId = 'hyperverge';
  readonly name = 'HyperVerge RC Advanced';
  readonly dataSource = 'hyperverge' as const;
  readonly isMock = false;
  constructor(private readonly appId: string, private readonly appKey: string) {}
  isConfigured() { return this.appId.trim().length > 0 && this.appKey.trim().length > 0; }

  async lookup(registrationNumber: string, signal: AbortSignal): Promise<VehicleDetails | null> {
    let response: Response;
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', appId: this.appId, appKey: this.appKey, transactionId: randomUUID(),
        },
        body: JSON.stringify({ reg_no: registrationNumber }),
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
    const numericStatus = typeof payload.statusCode === 'number' || (typeof payload.statusCode === 'string' && /^\d+$/.test(payload.statusCode))
      ? Number(payload.statusCode)
      : response.status;
    const statusCode = Number.isSafeInteger(numericStatus) ? numericStatus : response.status;
    if (payload.status === 'failure') {
      if (statusCode === 404) return null;
      if (statusCode === 400) throw new ProviderError(this.id, 'invalid_input', 'Provider rejected the registration format.');
      if (statusCode === 401 || statusCode === 403) throw new ProviderError(this.id, 'authentication', 'Provider authentication or permission failed.');
      if (statusCode === 429) throw new ProviderError(this.id, 'rate_limited', 'Provider rate limit reached.', true);
      throw new ProviderError(this.id, 'unavailable', 'Provider could not complete the lookup.', statusCode >= 500);
    }
    const result = isObject(payload.result) ? payload.result : null;
    const rcInfo = result && isObject(result.rcInfo) ? result.rcInfo : null;
    if (payload.status !== 'success' || !rcInfo) {
      throw new ProviderError(this.id, 'malformed_response', 'Provider response did not contain vehicle details.', true);
    }
    const returnedRegistration = readText(rcInfo, 'reg_no');
    if (returnedRegistration && normalizeRegistration(returnedRegistration) !== registrationNumber) {
      throw new ProviderError(this.id, 'malformed_response', 'Provider returned a different registration number.');
    }
    const insurance = isObject(rcInfo.vehicle_insurance_details) ? rcInfo.vehicle_insurance_details : {};
    const puc = isObject(rcInfo.vehicle_pucc_details) ? rcInfo.vehicle_pucc_details : {};
    const hasVehicleRecord = [
      returnedRegistration,
      readText(rcInfo, 'reg_date'),
      readText(rcInfo, 'vehicle_manufacturer_name'),
      readText(rcInfo, 'model'),
      readText(rcInfo, 'manufacturing_yr'),
      readText(rcInfo, 'fuel_descr'),
      readText(rcInfo, 'vehicle_class_desc'),
      readText(rcInfo, 'office_name'),
      readText(rcInfo, 'status'),
      readText(insurance, 'insurance_upto'),
      readText(puc, 'pucc_upto'),
      readText(rcInfo, 'fit_upto'),
    ].some(Boolean);
    if (!hasVehicleRecord) throw new ProviderError(this.id, 'malformed_response', 'Provider response did not contain a vehicle record.', true);

    return {
      registrationNumber,
      registrationDate: readText(rcInfo, 'reg_date'),
      manufacturer: readText(rcInfo, 'vehicle_manufacturer_name'),
      model: readText(rcInfo, 'model'),
      manufacturingYear: readText(rcInfo, 'manufacturing_yr'),
      fuelType: readText(rcInfo, 'fuel_descr'),
      vehicleClass: readText(rcInfo, 'vehicle_class_desc'),
      rtoName: readText(rcInfo, 'office_name'),
      registrationStatus: readText(rcInfo, 'status') ?? readText(result!, 'message'),
      insuranceValidUntil: readText(insurance, 'insurance_upto'),
      pucValidUntil: readText(puc, 'pucc_upto'),
      fitnessValidUntil: readText(rcInfo, 'fit_upto'),
      dataSource: this.dataSource,
      lastFetchedAt: new Date().toISOString(),
      isMock: false,
    };
  }
}

export { ENDPOINT as HYPERVERGE_RC_ENDPOINT };
