import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { SignJWT, type JWK } from 'jose';
import { BackendVehicleProvider } from '../../src/data/backendVehicleProvider.js';
import type { AppConfig } from '../src/config.js';
import { MemoryProviderConfigStore } from '../src/config/provider-config-store.js';
import type { VehicleDataProvider } from '../src/providers/provider.js';
import { createApp } from '../src/app.js';

test('React Native backend client integrates with the authenticated API and source verification', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const kid = 'mobile-integration-test';
  const jwk = publicKey.export({ format: 'jwk' }) as JWK;
  Object.assign(jwk, { kid, alg: 'RS256', use: 'sig' });
  const issuer = 'https://evehicle-integration.invalid';
  const jwksServer = createServer((_request, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));
  const jwksAddress = jwksServer.address() as AddressInfo;
  const config: AppConfig = {
    nodeEnv: 'test', host: '127.0.0.1', port: 0, trustProxy: '', logLevel: 'silent', corsOrigins: [],
    authMode: 'oidc', jwtIssuer: issuer, jwtAudience: 'evehicle-api', jwtJwksUrl: `http://127.0.0.1:${jwksAddress.port}/jwks`,
    eligibilityClaim: 'vehicle_lookup_eligible', adminRole: 'evehicle_admin',
    providerSettingsStore: 'memory', databaseUrl: '', mockProviderEnabled: false,
    consentAuditHmacKey: 'test-consent-audit-hmac-key-at-least-32-bytes', consentAuditRetentionDays: 365,
    stampMitraEnabled: false, stampMitraApiKey: '', stampMitraMaxCallsPerMinute: 50,
    hyperVergeEnabled: false, hyperVergeAppId: '', hyperVergeAppKey: '', hyperVergeMaxCallsPerMinute: 0,
    lookupRateLimitPerMinute: 50,
  };
  let providerReturnsRecord = true;
  const provider: VehicleDataProvider = {
    id: 'stampmitra', name: 'Synthetic integration provider', dataSource: 'stampmitra', isMock: false,
    isConfigured: () => true,
    lookup: async (registrationNumber) => providerReturnsRecord ? ({
      registrationNumber, registrationDate: '2020-02-03', manufacturer: 'Integration Motors', model: 'Test',
      manufacturingYear: null, fuelType: null, vehicleClass: 'Sample car', rtoName: null,
      registrationStatus: 'VALID · ACTIVE', insuranceValidUntil: null, pucValidUntil: null, fitnessValidUntil: null,
      dataSource: 'stampmitra', lastFetchedAt: new Date().toISOString(), isMock: false,
    }) : null,
  };
  const store = new MemoryProviderConfigStore([
    { providerId: 'stampmitra', enabled: true, priority: 1, timeoutMs: 1000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
    { providerId: 'hyperverge', enabled: false, priority: 2, timeoutMs: 1000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
    { providerId: 'mock', enabled: false, priority: 1000, timeoutMs: 1000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
  ]);
  const app = await createApp({ config, providers: [provider], configStore: store });
  let appStarted = false;
  try {
    await app.listen({ host: '127.0.0.1', port: 0 });
    appStarted = true;
    const address = app.server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const healthBefore = await (await fetch(`${baseUrl}/api/v1/health`)).json() as { liveLookupVerified: boolean };
    assert.equal(healthBefore.liveLookupVerified, false);

    const accessToken = await new SignJWT({ vehicle_lookup_eligible: true })
      .setProtectedHeader({ alg: 'RS256', kid }).setIssuer(issuer).setAudience('evehicle-api')
      .setSubject('integration-user').setIssuedAt().setExpirationTime('5m').sign(privateKey);
    const client = new BackendVehicleProvider(baseUrl, async () => accessToken, false);
    providerReturnsRecord = false;
    await assert.rejects(client.searchVehicle('XX00XX0000', true), /No vehicle record was found/);
    const healthAfterNotFound = await (await fetch(`${baseUrl}/api/v1/health`)).json() as { liveLookupVerified: boolean };
    assert.equal(healthAfterNotFound.liveLookupVerified, false);

    providerReturnsRecord = true;
    const result = await client.searchVehicle('XX00XX0000', true);
    assert.equal(result.source, 'live');
    assert.equal(result.data.isMock, false);
    assert.equal(result.data.dataSource, 'stampmitra');
    assert.equal(result.data.registration, 'XX00XX0000');

    const healthAfter = await (await fetch(`${baseUrl}/api/v1/health`)).json() as { liveLookupVerified: boolean };
    assert.equal(healthAfter.liveLookupVerified, true);
  } finally {
    if (appStarted) await app.close();
    else await app.close();
    await new Promise<void>((resolve, reject) => jwksServer.close((error) => error ? reject(error) : resolve()));
  }
});
