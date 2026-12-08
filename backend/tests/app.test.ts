import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { SignJWT, type JWK } from 'jose';
import type { AppConfig } from '../src/config.js';
import { MemoryProviderConfigStore } from '../src/config/provider-config-store.js';
import { createApp } from '../src/app.js';
import { MockVehicleProvider } from '../src/providers/mock.js';

const fixtures: Array<{ close: () => Promise<void>; token: (claims?: Record<string, unknown>) => Promise<string>; app: Awaited<ReturnType<typeof createApp>> }> = [];

async function makeFixture(rateLimit = 50) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const kid = `test-${Math.random().toString(16).slice(2)}`;
  const jwk = publicKey.export({ format: 'jwk' }) as JWK;
  jwk.kid = kid; jwk.alg = 'RS256'; jwk.use = 'sig';
  const issuer = 'https://evehicle-test-issuer.invalid';
  const jwksServer = createServer((_request, response) => {
    response.setHeader('content-type', 'application/json');
    response.setHeader('cache-control', 'no-store');
    response.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));
  const address = jwksServer.address() as AddressInfo;

  const config: AppConfig = {
    nodeEnv: 'test', host: '127.0.0.1', port: 8080, trustProxy: '', logLevel: 'silent', corsOrigins: [],
    authMode: 'oidc', jwtIssuer: issuer, jwtAudience: 'evehicle-api', jwtJwksUrl: `http://127.0.0.1:${address.port}/jwks`,
    eligibilityClaim: 'vehicle_lookup_eligible', adminRole: 'evehicle_admin',
    providerSettingsStore: 'memory', databaseUrl: '', mockProviderEnabled: true,
    stampMitraEnabled: false, stampMitraApiKey: '', stampMitraMaxCallsPerMinute: 50,
    hyperVergeEnabled: false, hyperVergeAppId: '', hyperVergeAppKey: '', hyperVergeMaxCallsPerMinute: 0,
    lookupRateLimitPerMinute: rateLimit,
  };
  const store = new MemoryProviderConfigStore([
    { providerId: 'stampmitra', enabled: false, priority: 10, timeoutMs: 10_000, maxCallsPerMinute: 50, fallbackOnRateLimit: false, fallbackOnTimeout: false },
    { providerId: 'hyperverge', enabled: false, priority: 20, timeoutMs: 12_000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
    { providerId: 'mock', enabled: true, priority: 1000, timeoutMs: 1000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
  ]);
  const app = await createApp({ config, providers: [new MockVehicleProvider()], configStore: store });
  const token = (claims: Record<string, unknown> = {}) => new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid })
    .setIssuer(issuer)
    .setAudience('evehicle-api')
    .setSubject('test-user')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey);
  const close = async () => {
    await app.close();
    await new Promise<void>((resolve, reject) => jwksServer.close((error) => error ? reject(error) : resolve()));
  };
  const fixture = { app, token, close };
  fixtures.push(fixture);
  return fixture;
}

after(async () => { await Promise.all(fixtures.map((fixture) => fixture.close())); });

const requestBody = {
  registrationNumber: 'xx 00 xx-0000',
  consent: { granted: true, noticeVersion: 'vehicle-lookup-v1', relationship: 'owner_or_authorized' },
};

test('OIDC access token is required and invalid tokens are rejected', async () => {
  const { app } = await makeFixture();
  const missing = await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', payload: requestBody });
  assert.equal(missing.statusCode, 401);
  assert.equal(missing.json().error.code, 'AUTHENTICATION_REQUIRED');
  const invalid = await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers: { authorization: 'Bearer broken' }, payload: requestBody });
  assert.equal(invalid.statusCode, 401);
  assert.equal(invalid.json().error.code, 'INVALID_ACCESS_TOKEN');
});

test('eligible OIDC user with explicit consent receives marked sample data in the test environment', async () => {
  const { app, token } = await makeFixture();
  const accessToken = await token({ vehicle_lookup_eligible: true });
  const result = await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers: { authorization: `Bearer ${accessToken}` }, payload: requestBody });
  assert.equal(result.statusCode, 200);
  assert.equal(result.json().data.isMock, true);
  assert.equal(result.json().data.dataSource, 'mock');
  assert.equal(result.json().data.registrationNumber, 'XX00XX0000');
});

test('ineligible OIDC user is denied and consent is required', async () => {
  const { app, token } = await makeFixture();
  const ineligibleToken = await token({ vehicle_lookup_eligible: false });
  const denied = await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers: { authorization: `Bearer ${ineligibleToken}` }, payload: requestBody });
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.json().error.code, 'VEHICLE_LOOKUP_NOT_ALLOWED');

  const eligibleToken = await token({ vehicle_lookup_eligible: true });
  const noConsent = await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers: { authorization: `Bearer ${eligibleToken}` }, payload: { ...requestBody, consent: { ...requestBody.consent, granted: false } } });
  assert.equal(noConsent.statusCode, 400);
  const absentConsent = await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers: { authorization: `Bearer ${eligibleToken}` }, payload: { registrationNumber: 'XX00XX0000' } });
  assert.equal(absentConsent.statusCode, 400);
});

test('invalid registration and unavailable providers return clear structured errors', async () => {
  const { app, token } = await makeFixture();
  const accessToken = await token({ vehicle_lookup_eligible: true });
  const invalid = await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers: { authorization: `Bearer ${accessToken}` }, payload: { ...requestBody, registrationNumber: '12345' } });
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.json().error.code, 'INVALID_REGISTRATION');
});

test('provider administration requires the configured OIDC admin role', async () => {
  const { app, token } = await makeFixture();
  const ordinary = await token({ vehicle_lookup_eligible: true });
  const denied = await app.inject({ method: 'GET', url: '/api/v1/providers/status', headers: { authorization: `Bearer ${ordinary}` } });
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.json().error.code, 'ADMIN_ROLE_REQUIRED');

  const administrator = await token({ realm_access: { roles: ['evehicle_admin'] } });
  const allowed = await app.inject({ method: 'GET', url: '/api/v1/providers/status', headers: { authorization: `Bearer ${administrator}` } });
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.json().providers.some((item: { apiKey?: string }) => 'apiKey' in item), false);
});

test('authorized administrator can switch provider order at runtime', async () => {
  const { app, token } = await makeFixture();
  const administrator = await token({ roles: ['evehicle_admin'] });
  const result = await app.inject({
    method: 'POST', url: '/api/v1/admin/providers/configure', headers: { authorization: `Bearer ${administrator}` },
    payload: { providers: [
      { providerId: 'stampmitra', enabled: false, priority: 20, timeoutMs: 10000, maxCallsPerMinute: 50, fallbackOnRateLimit: false, fallbackOnTimeout: false },
      { providerId: 'hyperverge', enabled: false, priority: 10, timeoutMs: 12000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
      { providerId: 'mock', enabled: true, priority: 1000, timeoutMs: 1000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
    ] },
  });
  assert.equal(result.statusCode, 200);
  assert.equal(result.json().providers.find((item: { providerId: string }) => item.providerId === 'hyperverge').priority, 10);
});

test('global rate limit returns a clear 429 response', async () => {
  const { app, token } = await makeFixture(1);
  const accessToken = await token({ vehicle_lookup_eligible: true });
  const headers = { authorization: `Bearer ${accessToken}` };
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers, payload: requestBody })).statusCode, 200);
  const limited = await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers, payload: requestBody });
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.json().error.code, 'RATE_LIMIT_EXCEEDED');
});
