import type { ProviderId, VehicleDataSource, VehicleDetails } from '../domain/vehicle.js';

export type ProviderErrorKind = 'invalid_input' | 'not_found' | 'timeout' | 'rate_limited' | 'authentication' | 'unavailable' | 'malformed_response' | 'unknown';

export class ProviderError extends Error {
  constructor(
    readonly providerId: ProviderId,
    readonly kind: ProviderErrorKind,
    message: string,
    readonly retryable = false,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export interface VehicleDataProvider {
  readonly id: ProviderId;
  readonly name: string;
  readonly dataSource: VehicleDataSource;
  readonly isMock: boolean;
  isConfigured(): boolean;
  lookup(registrationNumber: string, signal: AbortSignal): Promise<VehicleDetails | null>;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readText(object: Record<string, unknown>, key: string): string | null {
  const value = object[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function mapHttpFailure(providerId: ProviderId, status: number, retryAfter?: string | null): ProviderError {
  const after = retryAfter ? Number(retryAfter) : undefined;
  const retryAfterSeconds = after && Number.isFinite(after) ? Math.max(1, Math.min(after, 3600)) : undefined;
  if (status === 400) return new ProviderError(providerId, 'invalid_input', 'Provider rejected the registration format.');
  if (status === 401 || status === 403) return new ProviderError(providerId, 'authentication', 'Provider authentication or permission failed.');
  if (status === 404) return new ProviderError(providerId, 'not_found', 'No vehicle record was found.');
  if (status === 402) return new ProviderError(providerId, 'unavailable', 'Provider account needs attention.');
  if (status === 429) return new ProviderError(providerId, 'rate_limited', 'Provider rate limit reached.', true, retryAfterSeconds);
  if (status >= 500) return new ProviderError(providerId, 'unavailable', 'Vehicle provider is temporarily unavailable.', true);
  return new ProviderError(providerId, 'unknown', 'Vehicle provider returned an unexpected status.');
}
