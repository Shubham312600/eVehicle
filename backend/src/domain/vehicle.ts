export type ProviderId = 'stampmitra' | 'hyperverge' | 'mock';
export type VehicleDataSource = ProviderId | 'stampmitra_sandbox';

/** Only fields needed by the app UI are normalized or returned to clients. */
export type VehicleDetails = {
  registrationNumber: string;
  registrationDate: string | null;
  manufacturer: string | null;
  model: string | null;
  manufacturingYear: string | null;
  fuelType: string | null;
  vehicleClass: string | null;
  rtoName: string | null;
  registrationStatus: string | null;
  insuranceValidUntil: string | null;
  pucValidUntil: string | null;
  fitnessValidUntil: string | null;
  dataSource: VehicleDataSource;
  lastFetchedAt: string;
  isMock: boolean;
};

export type ProviderLookupResult =
  | { kind: 'found'; vehicle: VehicleDetails }
  | { kind: 'not_found' };

const indianRegistrationPattern = /^(?:[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}|\d{2}BH\d{4}[A-Z]{2})$/;

export function normalizeRegistration(value: string): string {
  return value.toUpperCase().replace(/[\s.-]/g, '');
}

export function isValidRegistration(value: string): boolean {
  return indianRegistrationPattern.test(normalizeRegistration(value));
}

export function nullableText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
