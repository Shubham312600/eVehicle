export type FeatureId =
  | 'rc'
  | 'challan'
  | 'fastag'
  | 'insurance'
  | 'history'
  | 'rto'
  | 'resale'
  | 'fuel'
  | 'compare'
  | 'licence'
  | 'used-cars'
  | 'service';

export type Feature = {
  id: FeatureId;
  title: string;
  subtitle: string;
  icon: string;
  tint: string;
};

export type VehicleRecord = {
  registration: string;
  manufacturer: string | null;
  model: string | null;
  manufacturingYear: string | null;
  fuelType: string | null;
  vehicleClass: string | null;
  registrationDate: string | null;
  rtoName: string | null;
  registrationStatus: string | null;
  insuranceValidUntil: string | null;
  pucValidUntil: string | null;
  fitnessValidUntil: string | null;
  dataSource: VehicleDataSource;
  lastFetchedAt: string;
  isMock: boolean;
};

export type VehicleDataSource = 'mock' | 'stampmitra_sandbox' | 'stampmitra' | 'hyperverge';

export type ChallanRecord = {
  id: string;
  date: string;
  place: string;
  reason: string;
  amount: number;
  status: 'Pending' | 'Paid';
};

export type ProviderResult<T> = {
  data: T;
  notice: string;
  source: 'mock' | 'live';
};

export interface VehicleProvider {
  readonly requiresConsent: boolean;
  searchVehicle(registration: string, consentGranted?: boolean): Promise<ProviderResult<VehicleRecord>>;
  searchChallans(registration: string): Promise<ProviderResult<ChallanRecord[]>>;
}
