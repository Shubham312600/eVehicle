import type { ProviderConfigStore, ProviderRuntimeConfig } from '../config/provider-config-store.js';
import type { ProviderId, ProviderLookupResult } from '../domain/vehicle.js';
import { ApiError } from '../domain/errors.js';
import { ProviderError, type VehicleDataProvider } from './provider.js';

type Circuit = { failures: number; openUntil: number; successes: number; lastSuccessAt: string | null; lastFailureAt: string | null; state: 'closed' | 'open' | 'half_open' };

export type ProviderStatus = ProviderRuntimeConfig & {
  configured: boolean;
  activationAllowed: boolean;
  mockData: boolean;
  circuit: Circuit['state'];
  consecutiveFailures: number;
  successes: number;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
};

const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 30_000;

export class ProviderManager {
  private readonly providers: Map<ProviderId, VehicleDataProvider>;
  private readonly circuits = new Map<ProviderId, Circuit>();
  private readonly windows = new Map<ProviderId, number[]>();

  constructor(
    providers: VehicleDataProvider[],
    private readonly store: ProviderConfigStore,
    private readonly production: boolean,
    private readonly allowLiveProviders = !production,
    private readonly now: () => number = Date.now,
  ) {
    this.providers = new Map(providers.map((provider) => [provider.id, provider]));
  }

  async lookup(registrationNumber: string): Promise<ProviderLookupResult> {
    const settings = (await this.store.list()).sort((a, b) => a.priority - b.priority);
    const enabled = settings.filter((item) => {
      const provider = this.providers.get(item.providerId);
      return item.enabled && provider && (provider.isMock ? !this.production : this.allowLiveProviders);
    });
    const configured = enabled.filter((item) => this.providers.get(item.providerId)?.isConfigured());
    if (configured.length === 0) throw new ApiError(503, 'NO_PROVIDER_AVAILABLE', 'Vehicle lookup is temporarily unavailable.');

    const errors: ProviderError[] = [];
    for (let index = 0; index < configured.length; index += 1) {
      const setting = configured[index];
      const provider = this.providers.get(setting.providerId)!;
      const circuit = this.getCircuit(provider.id);
      if (circuit.state === 'open' && circuit.openUntil > this.now()) continue;
      if (circuit.state === 'open') circuit.state = 'half_open';

      if (!this.takeRateSlot(provider.id, setting.maxCallsPerMinute)) {
        const limited = new ProviderError(provider.id, 'rate_limited', 'Provider request limit reached.', true);
        errors.push(limited);
        if (!setting.fallbackOnRateLimit) {
          throw new ApiError(503, 'PROVIDER_RATE_LIMITED', 'Vehicle lookup is temporarily limited. Please try again later.');
        }
        continue;
      }

      try {
        const vehicle = await this.withTimeout(provider, registrationNumber, setting.timeoutMs);
        if (!vehicle) {
          this.resetCircuit(provider.id);
          return { kind: 'not_found' };
        }
        if (vehicle.dataSource !== provider.dataSource || vehicle.isMock !== provider.isMock) {
          throw new ProviderError(provider.id, 'malformed_response', 'Provider source metadata did not match its configured environment.');
        }
        this.resetCircuit(provider.id);
        return { kind: 'found', vehicle };
      } catch (error) {
        const providerError = error instanceof ProviderError
          ? error
          : new ProviderError(provider.id, 'unknown', 'Vehicle provider failed.');
        if (providerError.kind === 'not_found') {
          this.resetCircuit(provider.id);
          return { kind: 'not_found' };
        }
        this.recordFailure(provider.id);
        errors.push(providerError);
        const mayFallback = providerError.retryable
          && (providerError.kind !== 'rate_limited' || setting.fallbackOnRateLimit)
          && (providerError.kind !== 'timeout' || setting.fallbackOnTimeout);
        if (!mayFallback) {
          if (providerError.kind === 'invalid_input') throw new ApiError(400, 'INVALID_REGISTRATION', 'The provider rejected this registration number.');
          if (providerError.kind === 'authentication') throw new ApiError(503, 'PROVIDER_AUTH_FAILED', 'Vehicle lookup is temporarily unavailable.');
          if (providerError.kind === 'rate_limited') throw new ApiError(503, 'PROVIDER_RATE_LIMITED', 'Vehicle lookup is temporarily limited. Please try again later.');
          throw new ApiError(503, 'PROVIDER_UNAVAILABLE', 'Vehicle lookup is temporarily unavailable.');
        }
      }
    }

    if (errors.length === 0) throw new ApiError(503, 'NO_PROVIDER_AVAILABLE', 'Vehicle lookup is temporarily unavailable.');
    throw new ApiError(503, 'ALL_PROVIDERS_UNAVAILABLE', 'Vehicle lookup is temporarily unavailable. Please try again later.');
  }

  async status(): Promise<ProviderStatus[]> {
    const settings = await this.store.list();
    return settings.map((item) => {
      const provider = this.providers.get(item.providerId);
      const circuit = this.getCircuit(item.providerId);
      const state = circuit.state === 'open' && circuit.openUntil <= this.now() ? 'half_open' : circuit.state;
      return {
        ...item,
        configured: provider?.isConfigured() ?? false,
        activationAllowed: provider ? (provider.isMock ? !this.production : this.allowLiveProviders) : false,
        mockData: provider?.isMock ?? item.providerId === 'mock',
        circuit: state,
        consecutiveFailures: circuit.failures,
        successes: circuit.successes,
        lastSuccessAt: circuit.lastSuccessAt,
        lastFailureAt: circuit.lastFailureAt,
      };
    });
  }

  async configure(items: ProviderRuntimeConfig[]): Promise<void> {
    if (items.length !== 3) throw new ApiError(400, 'INCOMPLETE_PROVIDER_CONFIG', 'Include all supported providers when changing provider settings.');
    const ids = new Set<ProviderId>();
    for (const item of items) {
      if (ids.has(item.providerId)) throw new ApiError(400, 'DUPLICATE_PROVIDER', 'A provider can only be configured once per request.');
      ids.add(item.providerId);
      if (item.priority < 1 || item.priority > 1000 || item.timeoutMs < 250 || item.timeoutMs > 30_000 || item.maxCallsPerMinute < 0 || item.maxCallsPerMinute > 10_000) {
        throw new ApiError(400, 'INVALID_PROVIDER_CONFIG', 'Provider priority, timeout, or rate limit is outside the allowed range.');
      }
      const provider = this.providers.get(item.providerId);
      if ((item.providerId === 'mock' || provider?.isMock) && this.production && item.enabled) {
        throw new ApiError(400, 'MOCK_PROVIDER_FORBIDDEN', 'Mock data cannot be enabled in production.');
      }
      if (provider && !provider.isMock && !this.allowLiveProviders && item.enabled) {
        throw new ApiError(409, 'LIVE_PROVIDER_AUTH_DISABLED', 'Live providers require OIDC authentication to be configured on the backend.');
      }
      if (item.enabled && !provider?.isConfigured()) {
        throw new ApiError(409, 'PROVIDER_CREDENTIALS_MISSING', 'Add the provider credentials to the backend secret store before enabling it.');
      }
    }
    if (ids.size !== 3 || !(['stampmitra', 'hyperverge', 'mock'] as ProviderId[]).every((id) => ids.has(id))) {
      throw new ApiError(400, 'INCOMPLETE_PROVIDER_CONFIG', 'Include each supported provider exactly once.');
    }
    await this.store.save(items);
  }

  private async withTimeout(provider: VehicleDataProvider, registrationNumber: string, timeoutMs: number) {
    const controller = new AbortController();
    let timeout: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new ProviderError(provider.id, 'timeout', 'Provider request timed out.', true));
      }, timeoutMs);
    });
    try { return await Promise.race([provider.lookup(registrationNumber, controller.signal), deadline]); }
    finally { if (timeout) clearTimeout(timeout); }
  }

  private takeRateSlot(id: ProviderId, limit: number): boolean {
    if (limit <= 0) return true;
    const now = this.now();
    const window = (this.windows.get(id) ?? []).filter((time) => now - time < 60_000);
    if (window.length >= limit) { this.windows.set(id, window); return false; }
    window.push(now);
    this.windows.set(id, window);
    return true;
  }

  private getCircuit(id: ProviderId): Circuit {
    let circuit = this.circuits.get(id);
    if (!circuit) {
      circuit = { failures: 0, openUntil: 0, successes: 0, lastSuccessAt: null, lastFailureAt: null, state: 'closed' };
      this.circuits.set(id, circuit);
    }
    return circuit;
  }

  private recordFailure(id: ProviderId) {
    const circuit = this.getCircuit(id);
    circuit.failures += 1;
    circuit.lastFailureAt = new Date(this.now()).toISOString();
    if (circuit.failures >= CIRCUIT_FAILURE_THRESHOLD) {
      circuit.state = 'open';
      circuit.openUntil = this.now() + CIRCUIT_OPEN_MS;
    }
  }

  private resetCircuit(id: ProviderId) {
    const circuit = this.getCircuit(id);
    circuit.failures = 0;
    circuit.openUntil = 0;
    circuit.state = 'closed';
    circuit.successes += 1;
    circuit.lastSuccessAt = new Date(this.now()).toISOString();
  }
}
