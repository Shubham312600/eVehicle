import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveProviderMode, assertMockResponseAllowed } from '../../src/data/providerMode.js';
import { BackendVehicleProvider } from '../../src/data/backendVehicleProvider.js';
import { readConfig } from '../src/config.js';

test('production frontend defaults to backend and rejects forced mock mode', () => {
  assert.equal(resolveProviderMode(undefined, false), 'backend');
  assert.throws(() => resolveProviderMode('mock', false), /disabled in production/);
  assert.equal(resolveProviderMode('mock', true), 'mock');
});

test('production backend rejects mock configuration', () => {
  assert.throws(() => readConfig({
    NODE_ENV: 'production', AUTH_MODE: 'oidc', JWT_ISSUER: 'https://issuer.example', JWT_AUDIENCE: 'evehicle-api',
    JWT_JWKS_URL: 'https://issuer.example/jwks', PROVIDER_SETTINGS_STORE: 'postgres', DATABASE_URL: 'postgres://example',
    CONSENT_AUDIT_HMAC_KEY: 'production-test-consent-audit-key-long-enough-32-bytes',
    MOCK_PROVIDER_ENABLED: 'true',
  }), /Mock vehicle data cannot be enabled in production/);
});

test('production requires a sufficiently long consent audit key', () => {
  assert.throws(() => readConfig({
    NODE_ENV: 'production', AUTH_MODE: 'oidc', JWT_ISSUER: 'https://issuer.example', JWT_AUDIENCE: 'evehicle-api',
    JWT_JWKS_URL: 'https://issuer.example/jwks', PROVIDER_SETTINGS_STORE: 'postgres', DATABASE_URL: 'postgres://example',
    MOCK_PROVIDER_ENABLED: 'false', CONSENT_AUDIT_HMAC_KEY: 'too-short',
  }), /consent audit HMAC key of at least 32 bytes/);
});

test('backend binds to loopback in development and the container interface in production by default', () => {
  assert.equal(readConfig({ NODE_ENV: 'development' }).host, '127.0.0.1');
  assert.equal(readConfig({
    NODE_ENV: 'production', AUTH_MODE: 'oidc', JWT_ISSUER: 'https://issuer.example', JWT_AUDIENCE: 'evehicle-api',
    JWT_JWKS_URL: 'https://issuer.example/jwks', PROVIDER_SETTINGS_STORE: 'postgres', DATABASE_URL: 'postgres://example',
    CONSENT_AUDIT_HMAC_KEY: 'production-test-consent-audit-key-long-enough-32-bytes',
    MOCK_PROVIDER_ENABLED: 'false',
  }).host, '0.0.0.0');
});

test('production backend rejects insecure OIDC URLs', () => {
  assert.throws(() => readConfig({
    NODE_ENV: 'production', AUTH_MODE: 'oidc', JWT_ISSUER: 'http://issuer.example', JWT_AUDIENCE: 'evehicle-api',
    JWT_JWKS_URL: 'http://issuer.example/jwks', PROVIDER_SETTINGS_STORE: 'postgres', DATABASE_URL: 'postgres://example',
    CONSENT_AUDIT_HMAC_KEY: 'production-test-consent-audit-key-long-enough-32-bytes',
    MOCK_PROVIDER_ENABLED: 'false',
  }), /Production OIDC URLs must use HTTPS/);
});

test('production client blocks a backend response marked as mock', () => {
  assert.throws(() => assertMockResponseAllowed(true, false), /sample response was blocked/);
  assert.doesNotThrow(() => assertMockResponseAllowed(true, true));
  assert.doesNotThrow(() => assertMockResponseAllowed(false, false));
});

test('production client rejects inconsistent source metadata', async () => {
  const provider = new BackendVehicleProvider('https://api.example', async () => 'signed-user-token', false);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ data: {
    registrationNumber: 'XX00XX0000', dataSource: 'stampmitra', isMock: true,
  } }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
  try { await assert.rejects(provider.searchVehicle('XX00XX0000', true), /source metadata/); }
  finally { globalThis.fetch = originalFetch; }
});

test('backend client sends nothing if there is no authenticated session', async () => {
  let fetchCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => { fetchCalls += 1; throw new Error('should not be called'); }) as typeof fetch;
  try {
    const provider = new BackendVehicleProvider('https://api.example', async () => null, true);
    await assert.rejects(provider.searchVehicle('XX00XX0000', true), /No registration number was sent/);
    assert.equal(fetchCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('backend client sends registration only with sign-in and explicit consent', async () => {
  const originalFetch = globalThis.fetch;
  let request: RequestInit | undefined;
  globalThis.fetch = (async (_input, init) => {
    request = init;
    return new Response(JSON.stringify({ data: {
      registrationNumber: 'XX00XX0000', dataSource: 'stampmitra', isMock: false,
      lastFetchedAt: '2026-12-09T00:00:00.000Z', registrationStatus: 'VALID · ACTIVE',
    } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    const provider = new BackendVehicleProvider('https://api.example', async () => 'signed-user-token', false);
    await assert.rejects(provider.searchVehicle('XX00XX0000', false), /owner’s permission/);
    const result = await provider.searchVehicle('XX00XX0000', true);
    assert.equal(result.source, 'live');
    assert.equal((request?.headers as Record<string, string>).Authorization, 'Bearer signed-user-token');
    const body = JSON.parse(String(request?.body));
    assert.equal(body.consent.granted, true);
    assert.equal(body.consent.noticeVersion, 'vehicle-lookup-v1');
  } finally { globalThis.fetch = originalFetch; }
});
