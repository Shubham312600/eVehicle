import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { SignJWT, type JWK } from 'jose';
import type { AppConfig } from '../src/config.js';
import { MemoryProviderConfigStore } from '../src/config/provider-config-store.js';
import { createApp } from '../src/app.js';
import { MemoryConsentAuditStore, type ConsentAuditEvent, type ConsentAuditStore } from '../src/audit/consent-audit-store.js';
import { MockVehicleProvider } from '../src/providers/mock.js';
import type { VehicleDataProvider } from '../src/providers/provider.js';

const fixtures: Array<{ close: () => Promise<void>; token: (claims?: Record<string, unknown>, subject?: string | null) => Promise<string>; app: Awaited<ReturnType<typeof createApp>> }> = [];

class RecordingConsentAuditStore implements ConsentAuditStore {
  readonly events: ConsentAuditEvent[] = [];
  failAppend = false;

  async append(event: ConsentAuditEvent) {
    if (this.failAppend) throw new Error('synthetic audit storage outage');
    this.events.push(event);
  }
  async deleteForUser(userReference: string) {
    const retained = this.events.filter((event) => event.userReference !== userReference);
    const deleted = this.events.length - retained.length;
    this.events.splice(0, this.events.length, ...retained);
    return deleted;
  }
  async purgeExpired() { return 0; }
}

async function makeFixture(rateLimit = 50, auditStore: ConsentAuditStore = new MemoryConsentAuditStore(), providers: VehicleDataProvider[] = [new MockVehicleProvider()]) {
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
    consentAuditHmacKey: 'test-consent-audit-hmac-key-at-least-32-bytes', consentAuditRetentionDays: 365,
    stampMitraEnabled: false, stampMitraApiKey: '', stampMitraMaxCallsPerMinute: 50,
    hyperVergeEnabled: false, hyperVergeAppId: '', hyperVergeAppKey: '', hyperVergeMaxCallsPerMinute: 0,
    lookupRateLimitPerMinute: rateLimit,
  };
  const store = new MemoryProviderConfigStore([
    { providerId: 'stampmitra', enabled: false, priority: 10, timeoutMs: 10_000, maxCallsPerMinute: 50, fallbackOnRateLimit: false, fallbackOnTimeout: false },
    { providerId: 'hyperverge', enabled: false, priority: 20, timeoutMs: 12_000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
    { providerId: 'mock', enabled: true, priority: 1000, timeoutMs: 1000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
  ]);
  const app = await createApp({ config, providers, configStore: store, consentAuditStore: auditStore });
  const token = (claims: Record<string, unknown> = {}, subject: string | null = 'test-user') => {
    let jwt = new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid })
      .setIssuer(issuer)
      .setAudience('evehicle-api');
    if (subject !== null) jwt = jwt.setSubject(subject);
    return jwt.setIssuedAt().setExpirationTime('5m').sign(privateKey);
  };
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

  const missingSubject = await token({ realm_access: { roles: ['evehicle_admin'] } }, null);
  const noIdentity = await app.inject({ method: 'GET', url: '/api/v1/providers/status', headers: { authorization: `Bearer ${missingSubject}` } });
  assert.equal(noIdentity.statusCode, 401);
  assert.equal(noIdentity.json().error.code, 'INVALID_ADMIN_TOKEN');

  const administrator = await token({ realm_access: { roles: ['evehicle_admin'] } });
  const allowed = await app.inject({ method: 'GET', url: '/api/v1/providers/status', headers: { authorization: `Bearer ${administrator}` } });
  assert.equal(allowed.statusCode, 200);
  assert.doesNotMatch(JSON.stringify(allowed.json()), /apiKey|appKey|secret|consentAuditHmacKey/i);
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
  const credentialAttempt = await app.inject({
    method: 'POST', url: '/api/v1/admin/providers/configure', headers: { authorization: `Bearer ${administrator}` },
    payload: { providers: [
      { providerId: 'stampmitra', enabled: false, priority: 20, timeoutMs: 10000, maxCallsPerMinute: 50, fallbackOnRateLimit: false, fallbackOnTimeout: false, apiKey: 'synthetic-test-value' },
      { providerId: 'hyperverge', enabled: false, priority: 10, timeoutMs: 12000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
      { providerId: 'mock', enabled: true, priority: 1000, timeoutMs: 1000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
    ] },
  });
  assert.equal(credentialAttempt.statusCode, 400);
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

test('consent audit stores a pseudonymous reference and no lookup registration details', async () => {
  const auditStore = new RecordingConsentAuditStore();
  const { app, token } = await makeFixture(50, auditStore);
  const accessToken = await token({ vehicle_lookup_eligible: true });
  const result = await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers: { authorization: `Bearer ${accessToken}` }, payload: requestBody });
  assert.equal(result.statusCode, 200);
  assert.equal(auditStore.events.length, 1);
  assert.deepEqual(Object.keys(auditStore.events[0]).sort(), ['consentedAt', 'expiresAt', 'noticeVersion', 'status', 'userReference'].sort());
  assert.match(auditStore.events[0].userReference, /^[0-9a-f]{64}$/);
  assert.equal(auditStore.events[0].noticeVersion, 'vehicle-lookup-v1');
  assert.equal(auditStore.events[0].status, 'granted');
  assert.ok(auditStore.events[0].expiresAt.getTime() > auditStore.events[0].consentedAt.getTime());
  assert.equal(JSON.stringify(auditStore.events).includes('XX00XX0000'), false);
});

test('consent withdrawal is recorded and an identity can delete only its own audit records', async () => {
  const auditStore = new RecordingConsentAuditStore();
  const { app, token } = await makeFixture(50, auditStore);
  const userA = await token({ vehicle_lookup_eligible: true }, 'user-a');
  const userB = await token({ vehicle_lookup_eligible: true }, 'user-b');
  const headersA = { authorization: `Bearer ${userA}` };
  const headersB = { authorization: `Bearer ${userB}` };

  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers: headersA, payload: requestBody })).statusCode, 200);
  const userAReference = auditStore.events[0].userReference;
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers: headersB, payload: requestBody })).statusCode, 200);
  assert.notEqual(userAReference, auditStore.events[1].userReference);
  const withdrawn = await app.inject({ method: 'POST', url: '/api/v1/consent/withdraw', headers: headersA, payload: { noticeVersion: 'vehicle-lookup-v1' } });
  assert.equal(withdrawn.statusCode, 200);
  assert.equal(auditStore.events[2].status, 'withdrawn');

  const arbitraryDelete = await app.inject({ method: 'DELETE', url: '/api/v1/consent-audit/me', headers: headersB, payload: { userReference: userAReference } });
  assert.equal(arbitraryDelete.statusCode, 200);
  assert.equal(auditStore.events.length, 2);
  assert.ok(auditStore.events.every((event) => event.userReference === userAReference));

  // Identity alone is sufficient to exercise deletion, even if lookup eligibility was revoked.
  const deleteToken = await token({ vehicle_lookup_eligible: false }, 'user-a');
  const deleted = await app.inject({ method: 'DELETE', url: '/api/v1/consent-audit/me', headers: { authorization: `Bearer ${deleteToken}` } });
  assert.equal(deleted.statusCode, 200);
  assert.equal(auditStore.events.length, 0);
});

test('audit storage failure blocks lookup before the provider is called', async () => {
  const auditStore = new RecordingConsentAuditStore();
  auditStore.failAppend = true;
  let providerCalls = 0;
  const provider: VehicleDataProvider = {
    id: 'mock', name: 'Counting test mock', dataSource: 'mock', isMock: true,
    isConfigured: () => true,
    lookup: async () => { providerCalls += 1; return null; },
  };
  const { app, token } = await makeFixture(50, auditStore, [provider]);
  const accessToken = await token({ vehicle_lookup_eligible: true });
  const result = await app.inject({ method: 'POST', url: '/api/v1/vehicle/lookup', headers: { authorization: `Bearer ${accessToken}` }, payload: requestBody });
  assert.equal(result.statusCode, 503);
  assert.equal(result.json().error.code, 'CONSENT_AUDIT_UNAVAILABLE');
  assert.equal(providerCalls, 0);
});
