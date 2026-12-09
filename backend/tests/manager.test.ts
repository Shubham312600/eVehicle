import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryProviderConfigStore, type ProviderRuntimeConfig } from '../src/config/provider-config-store.js';
import { ApiError } from '../src/domain/errors.js';
import type { ProviderId, VehicleDetails } from '../src/domain/vehicle.js';
import { MockVehicleProvider } from '../src/providers/mock.js';
import { ProviderError, type VehicleDataProvider } from '../src/providers/provider.js';
import { ProviderManager } from '../src/providers/provider-manager.js';
import { MemoryProviderRuntimeStateStore } from '../src/providers/runtime-state-store.js';

const sample: VehicleDetails = {
  registrationNumber: 'XX00XX0000', registrationDate: null, manufacturer: 'Test', model: null, manufacturingYear: null,
  fuelType: null, vehicleClass: null, rtoName: null, registrationStatus: 'ACTIVE', insuranceValidUntil: null,
  pucValidUntil: null, fitnessValidUntil: null, dataSource: 'stampmitra', lastFetchedAt: '2026-12-09T00:00:00.000Z', isMock: false,
};

function config(providerId: ProviderId, overrides: Partial<ProviderRuntimeConfig> = {}): ProviderRuntimeConfig {
  return { providerId, enabled: true, priority: 1, timeoutMs: 500, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false, ...overrides };
}

function fakeProvider(id: ProviderId, lookup: VehicleDataProvider['lookup'], configured = true): VehicleDataProvider {
  return { id, name: id, dataSource: id, isMock: id === 'mock', isConfigured: () => configured, lookup };
}

test('primary timeout falls back sequentially to a secondary provider', async () => {
  const order: string[] = [];
  const primary = fakeProvider('stampmitra', async () => { order.push('primary'); throw new ProviderError('stampmitra', 'timeout', 'timeout', true); });
  const secondary = fakeProvider('hyperverge', async () => { order.push('secondary'); return { ...sample, dataSource: 'hyperverge' }; });
  const manager = new ProviderManager([primary, secondary], new MemoryProviderConfigStore([config('stampmitra', { fallbackOnTimeout: true }), config('hyperverge', { priority: 2 })]), false, true);
  const result = await manager.lookup('XX00XX0000');
  assert.equal(result.kind, 'found');
  if (result.kind === 'found') assert.equal(result.vehicle.dataSource, 'hyperverge');
  assert.deepEqual(order, ['primary', 'secondary']);
});

test('not-found is definitive and does not trigger a paid fallback', async () => {
  let secondaryCalls = 0;
  const primary = fakeProvider('stampmitra', async () => null);
  const secondary = fakeProvider('hyperverge', async () => { secondaryCalls += 1; return sample; });
  const manager = new ProviderManager([primary, secondary], new MemoryProviderConfigStore([config('stampmitra', { fallbackOnTimeout: true }), config('hyperverge', { priority: 2 })]), false, true);
  assert.deepEqual(await manager.lookup('XX00XX0000'), { kind: 'not_found' });
  assert.equal(secondaryCalls, 0);
  const status = await manager.status();
  assert.equal(status[0].successes, 1);
  assert.equal(status[0].recordsFound, 0);
});

test('a found provider record is counted separately from completed responses', async () => {
  const provider = fakeProvider('stampmitra', async () => ({ ...sample, dataSource: 'stampmitra' }));
  const manager = new ProviderManager([provider], new MemoryProviderConfigStore([config('stampmitra')]), false, true);
  assert.equal((await manager.lookup('XX00XX0000')).kind, 'found');
  const status = await manager.status();
  assert.equal(status[0].successes, 1);
  assert.equal(status[0].recordsFound, 1);
});

test('invalid input and provider authentication errors do not fall back', async () => {
  let secondaryCalls = 0;
  const primary = fakeProvider('stampmitra', async () => { throw new ProviderError('stampmitra', 'invalid_input', 'bad input'); });
  const secondary = fakeProvider('hyperverge', async () => { secondaryCalls += 1; return sample; });
  const manager = new ProviderManager([primary, secondary], new MemoryProviderConfigStore([config('stampmitra'), config('hyperverge', { priority: 2 })]), false, true);
  await assert.rejects(manager.lookup('XX00XX0000'), (error: unknown) => error instanceof ApiError && error.statusCode === 400);
  assert.equal(secondaryCalls, 0);
});

test('all transient provider failures return an unavailable error', async () => {
  const primary = fakeProvider('stampmitra', async () => { throw new ProviderError('stampmitra', 'timeout', 'timeout', true); });
  const secondary = fakeProvider('hyperverge', async () => { throw new ProviderError('hyperverge', 'unavailable', 'offline', true); });
  const manager = new ProviderManager([primary, secondary], new MemoryProviderConfigStore([config('stampmitra', { fallbackOnTimeout: true }), config('hyperverge', { priority: 2 })]), false, true);
  await assert.rejects(manager.lookup('XX00XX0000'), (error: unknown) => error instanceof ApiError && error.code === 'ALL_PROVIDERS_UNAVAILABLE');
});

test('timeout fallback is off by default to avoid charging a second provider on an ambiguous timeout', async () => {
  let secondaryCalls = 0;
  const primary = fakeProvider('stampmitra', async () => { throw new ProviderError('stampmitra', 'timeout', 'timeout', true); });
  const secondary = fakeProvider('hyperverge', async () => { secondaryCalls += 1; return { ...sample, dataSource: 'hyperverge' }; });
  const manager = new ProviderManager([primary, secondary], new MemoryProviderConfigStore([config('stampmitra'), config('hyperverge', { priority: 2 })]), false, true);
  await assert.rejects(manager.lookup('XX00XX0000'), (error: unknown) => error instanceof ApiError && error.code === 'PROVIDER_UNAVAILABLE');
  assert.equal(secondaryCalls, 0);
});

test('provider priority can be changed at runtime without recreating the manager', async () => {
  const calls: string[] = [];
  const a = fakeProvider('stampmitra', async () => { calls.push('stampmitra'); return { ...sample, dataSource: 'stampmitra' }; });
  const b = fakeProvider('hyperverge', async () => { calls.push('hyperverge'); return { ...sample, dataSource: 'hyperverge' }; });
  const store = new MemoryProviderConfigStore([config('stampmitra'), config('hyperverge', { enabled: false, priority: 2 })]);
  const manager = new ProviderManager([a, b], store, false, true);
  await manager.lookup('XX00XX0000');
  await manager.configure([
    config('stampmitra', { enabled: false }),
    config('hyperverge', { enabled: true, priority: 1 }),
    config('mock', { enabled: false, priority: 1000 }),
  ]);
  const next = await manager.lookup('XX00XX0000');
  assert.equal(next.kind, 'found');
  if (next.kind === 'found') assert.equal(next.vehicle.dataSource, 'hyperverge');
  assert.deepEqual(calls, ['stampmitra', 'hyperverge']);
});

test('provider-local rate limit stops repeated calls unless rate-limit fallback is enabled', async () => {
  let calls = 0;
  const primary = fakeProvider('stampmitra', async () => { calls += 1; return { ...sample, dataSource: 'stampmitra' }; });
  const manager = new ProviderManager([primary], new MemoryProviderConfigStore([config('stampmitra', { maxCallsPerMinute: 1 })]), false, true);
  await manager.lookup('XX00XX0000');
  await assert.rejects(manager.lookup('XX00XX0000'), (error: unknown) => error instanceof ApiError && error.code === 'PROVIDER_RATE_LIMITED');
  assert.equal(calls, 1);
});

test('provider-local rate limit can fall back only when its admin switch is enabled', async () => {
  let secondaryCalls = 0;
  const primary = fakeProvider('stampmitra', async () => ({ ...sample, dataSource: 'stampmitra' }));
  const secondary = fakeProvider('hyperverge', async () => { secondaryCalls += 1; return { ...sample, dataSource: 'hyperverge' }; });
  const manager = new ProviderManager([primary, secondary], new MemoryProviderConfigStore([
    config('stampmitra', { maxCallsPerMinute: 1, fallbackOnRateLimit: true }),
    config('hyperverge', { priority: 2 }),
  ]), false, true);
  await manager.lookup('XX00XX0000');
  const fallback = await manager.lookup('XX00XX0000');
  assert.equal(fallback.kind, 'found');
  if (fallback.kind === 'found') assert.equal(fallback.vehicle.dataSource, 'hyperverge');
  assert.equal(secondaryCalls, 1);
});

test('mock provider cannot be enabled for production', async () => {
  const mock = new MockVehicleProvider();
  const manager = new ProviderManager([mock], new MemoryProviderConfigStore([config('mock', { enabled: false })]), true, false);
  await assert.rejects(manager.configure([
    config('stampmitra', { enabled: false }),
    config('hyperverge', { enabled: false, priority: 2 }),
    config('mock', { enabled: true, priority: 1000 }),
  ]), (error: unknown) => error instanceof ApiError && error.code === 'MOCK_PROVIDER_FORBIDDEN');
  await assert.rejects(manager.lookup('XX00XX0000'), (error: unknown) => error instanceof ApiError && error.code === 'NO_PROVIDER_AVAILABLE');
});

test('manager enforces its own request timeout and falls back', async () => {
  let secondaryCalls = 0;
  const primary = fakeProvider('stampmitra', () => new Promise(() => undefined));
  const secondary = fakeProvider('hyperverge', async () => { secondaryCalls += 1; return { ...sample, dataSource: 'hyperverge' }; });
  const manager = new ProviderManager([primary, secondary], new MemoryProviderConfigStore([
    config('stampmitra', { timeoutMs: 250, fallbackOnTimeout: true }), config('hyperverge', { priority: 2 }),
  ]), false, true);
  const result = await manager.lookup('XX00XX0000');
  assert.equal(result.kind, 'found');
  assert.equal(secondaryCalls, 1);
});

test('circuit breaker opens after three failures and resets after a successful probe', async () => {
  let now = 1_000;
  let calls = 0;
  const provider = fakeProvider('stampmitra', async () => {
    calls += 1;
    if (calls <= 3) throw new ProviderError('stampmitra', 'unavailable', 'offline', true);
    return { ...sample, dataSource: 'stampmitra' };
  });
  const manager = new ProviderManager([provider], new MemoryProviderConfigStore([config('stampmitra')]), false, true, () => now);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await assert.rejects(manager.lookup('XX00XX0000'), (error: unknown) => error instanceof ApiError && error.code === 'ALL_PROVIDERS_UNAVAILABLE');
  }
  assert.equal((await manager.status())[0].circuit, 'open');
  await assert.rejects(manager.lookup('XX00XX0000'), (error: unknown) => error instanceof ApiError && error.code === 'NO_PROVIDER_AVAILABLE');
  assert.equal(calls, 3);
  now += 30_001;
  assert.equal((await manager.lookup('XX00XX0000')).kind, 'found');
  assert.equal((await manager.status())[0].circuit, 'closed');
});

test('provider data source must match live or sandbox configuration', async () => {
  const broken = fakeProvider('stampmitra', async () => ({ ...sample, isMock: true, dataSource: 'stampmitra' }));
  const manager = new ProviderManager([broken], new MemoryProviderConfigStore([config('stampmitra')]), false, true);
  await assert.rejects(manager.lookup('XX00XX0000'), (error: unknown) => error instanceof ApiError && error.code === 'PROVIDER_UNAVAILABLE');
});

test('shared provider state enforces rate limits and shares found-record health across managers', async () => {
  const runtimeState = new MemoryProviderRuntimeStateStore();
  const providerConfig = new MemoryProviderConfigStore([config('stampmitra', { maxCallsPerMinute: 1 })]);
  let calls = 0;
  const provider = fakeProvider('stampmitra', async () => { calls += 1; return { ...sample, dataSource: 'stampmitra' }; });
  const first = new ProviderManager([provider], providerConfig, false, true, Date.now, runtimeState);
  const second = new ProviderManager([provider], providerConfig, false, true, Date.now, runtimeState);

  assert.equal((await first.lookup('XX00XX0000')).kind, 'found');
  await assert.rejects(second.lookup('XX00XX0000'), (error: unknown) => error instanceof ApiError && error.code === 'PROVIDER_RATE_LIMITED');
  assert.equal(calls, 1);
  assert.equal((await second.status())[0].recordsFound, 1);
});

test('shared circuit breaker permits only one half-open probe across managers', async () => {
  let now = 1_000;
  let calls = 0;
  let fail = true;
  const runtimeState = new MemoryProviderRuntimeStateStore();
  const providerConfig = new MemoryProviderConfigStore([config('stampmitra')]);
  const provider = fakeProvider('stampmitra', async () => {
    calls += 1;
    if (fail) throw new ProviderError('stampmitra', 'unavailable', 'offline', true);
    return { ...sample, dataSource: 'stampmitra' };
  });
  const first = new ProviderManager([provider], providerConfig, false, true, () => now, runtimeState);
  const second = new ProviderManager([provider], providerConfig, false, true, () => now, runtimeState);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await assert.rejects(first.lookup('XX00XX0000'), (error: unknown) => error instanceof ApiError && error.code === 'ALL_PROVIDERS_UNAVAILABLE');
  }
  assert.equal((await second.status())[0].circuit, 'open');

  fail = false;
  now += 30_001;
  const probes = await Promise.allSettled([first.lookup('XX00XX0000'), second.lookup('XX00XX0000')]);
  assert.equal(calls, 4);
  assert.equal(probes.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(probes.filter((result) => result.status === 'rejected').length, 1);
  assert.equal((await second.status())[0].recordsFound, 1);
});
