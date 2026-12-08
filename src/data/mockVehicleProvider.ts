import type { ChallanRecord, ProviderResult, VehicleProvider, VehicleRecord } from './types';

const pause = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/** Synthetic data only. The sample registration is deliberately not a real Indian state code. */
const demoVehicle: VehicleRecord = {
  registration: 'XX00XX0000',
  manufacturer: 'Demo Motors',
  model: 'City Hatchback',
  manufacturingYear: '2022',
  fuelType: 'Petrol',
  vehicleClass: 'Sample Motor Car',
  registrationDate: '12 Aug 2022',
  rtoName: 'Demo RTO (sample)',
  registrationStatus: 'Sample only',
  insuranceValidUntil: '11 Aug 2027',
  pucValidUntil: '30 Sep 2026',
  fitnessValidUntil: '11 Aug 2037',
  dataSource: 'mock',
  lastFetchedAt: new Date().toISOString(),
  isMock: true,
};

const demoChallans: ChallanRecord[] = [
  { id: 'DEMO-CH-1042', date: '18 Oct 2025', place: 'Sample Road, Demo City', reason: 'Signal violation (sample)', amount: 500, status: 'Pending' },
  { id: 'DEMO-CH-0817', date: '02 Jun 2025', place: 'Demo Ring Road', reason: 'Parking zone (sample)', amount: 300, status: 'Paid' },
];

function normalizeRegistration(value: string): string {
  return value.replace(/[\s-]/g, '').toUpperCase();
}

function validateRegistration(value: string): void {
  const normalized = normalizeRegistration(value);
  const indianRegistration = /^(?:[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{1,4}|BH\d{2}[A-Z]{2}\d{4})$/;
  if (!indianRegistration.test(normalized)) {
    throw new Error('Enter a valid registration number, for example XX00XX0000.');
  }
}

export class MockVehicleProvider implements VehicleProvider {
  readonly requiresConsent = false;

  async searchVehicle(registration: string): Promise<ProviderResult<VehicleRecord>> {
    validateRegistration(registration);
    await pause(450);
    if (normalizeRegistration(registration) !== demoVehicle.registration) {
      throw new Error('No sample record found. This app is using demo data only.');
    }
    return {
      data: { ...demoVehicle },
      notice: 'Synthetic sample data for layout preview. It is not verified and does not describe a real vehicle.',
      source: 'mock',
    };
  }

  async searchChallans(registration: string): Promise<ProviderResult<ChallanRecord[]>> {
    validateRegistration(registration);
    await pause(500);
    if (normalizeRegistration(registration) !== demoVehicle.registration) {
      throw new Error('No sample challans found. This app is using demo data only.');
    }
    return {
      data: demoChallans.map((challan) => ({ ...challan })),
      notice: 'Synthetic challan examples only. No court, police, or payment system was contacted.',
      source: 'mock',
    };
  }
}
