import type { ProviderConfigStore, ProviderRuntimeConfig } from '../config/provider-config-store.js';
import type { ProviderId, ProviderLookupResult } from '../domain/vehicle.js';
import { ApiError } from '../domain/errors.js';
import { ProviderError, type VehicleDataProvider } from './provider.js';
import { MemoryProviderRuntimeStateStore, type ProviderCircuit, type ProviderRuntimeStateStore } from './runtime-state-store.js';

export type ProviderStatus = ProviderRuntimeConfig & {
  configured: boolean;
  activationAllowed: boolean;
  mockData: boolean;
  circuit: ProviderCircuit;
  consecutiveFailures: number;
  successes: number;
  recordsFound: number;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
};

const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 30_000;
const HALF_OPEN_PROBE_LEASE_MS = 15_000;

export class ProviderManager {
  private readonly providers: Map<ProviderId, VehicleDataProvider>;

  constructor(
    providers: VehicleDataProvider[],
    private readonly store: ProviderConfigStore,
    private readonly production: boolean,
    private readonly allowLiveProviders = !production,
    private readonly now: () => number = Date.now,
    private readonly runtimeState: ProviderRuntimeStateStore = new MemoryProviderRuntimeStateStore(),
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
    for (const setting of configured) {
      const provider = this.providers.get(setting.providerId)!;
      const now = this.now();
      const permitted = await this.runtimeState.acquirePermit(provider.id, now, HALF_OPEN_PROBE_LEASE_MS);
      if (!permitted) continue;

      if (!await this.runtimeState.consumeRateSlot(provider.id, setting.maxCallsPerMinute, now)) {
        await this.runtimeState.releasePermit(provider.id);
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
          await this.runtimeState.recordResponse(provider.id, false, this.now());
          return { kind: 'not_found' };
        }
        if (vehicle.dataSource !== provider.dataSource || vehicle.isMock !== provider.isMock) {
          throw new ProviderError(provider.id, 'malformed_response', 'Provider source metadata did not match its configured environment.');
        }
        await this.runtimeState.recordResponse(provider.id, true, this.now());
        return { kind: 'found', vehicle };
      } catch (error) {
        const providerError = error instanceof ProviderError
          ? error
          : new ProviderError(provider.id, 'unknown', 'Vehicle provider failed.');
        if (providerError.kind === 'not_found') {
          await this.runtimeState.recordResponse(provider.id, false, this.now());
          return { kind: 'not_found' };
        }
        await this.runtimeState.recordFailure(provider.id, CIRCUIT_FAILURE_THRESHOLD, CIRCUIT_OPEN_MS, this.now());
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
    return Promise.all(settings.map(async (item) => {
      const provider = this.providers.get(item.providerId);
      const state = await this.runtimeState.getState(item.providerId, this.now());
      return {
        ...item,
        configured: provider?.isConfigured() ?? false,
        activationAllowed: provider ? (provider.isMock ? !this.production : this.allowLiveProviders) : false,
        mockData: provider?.isMock ?? item.providerId === 'mock',
        circuit: state.circuit,
        consecutiveFailures: state.consecutiveFailures,
        successes: state.successes,
        recordsFound: state.recordsFound,
        lastSuccessAt: state.lastSuccessAt,
        lastFailureAt: state.lastFailureAt,
      };
    }));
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
}
