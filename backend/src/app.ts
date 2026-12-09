import { createHmac, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { Pool } from 'pg';
import type { AppConfig } from './config.js';
import { MemoryProviderConfigStore, type ProviderConfigStore, type ProviderRuntimeConfig } from './config/provider-config-store.js';
import { createAdminAuthenticator, createIdentityAuthenticator, createUserAuthenticator } from './auth.js';
import { MemoryConsentAuditStore, type ConsentAuditStore } from './audit/consent-audit-store.js';
import { ApiError } from './domain/errors.js';
import { isValidRegistration, normalizeRegistration, type ProviderId } from './domain/vehicle.js';
import { HyperVergeProvider } from './providers/hyperverge.js';
import { MockVehicleProvider } from './providers/mock.js';
import { ProviderManager } from './providers/provider-manager.js';
import type { VehicleDataProvider } from './providers/provider.js';
import { StampMitraProvider } from './providers/stampmitra.js';
import { MemoryProviderRuntimeStateStore, type ProviderRuntimeStateStore } from './providers/runtime-state-store.js';

export type AppDependencies = {
  config: AppConfig;
  providers?: VehicleDataProvider[];
  configStore?: ProviderConfigStore;
  consentAuditStore?: ConsentAuditStore;
  runtimeStateStore?: ProviderRuntimeStateStore;
  pool?: Pool;
};

export function defaultProviderConfigs(config: AppConfig): ProviderRuntimeConfig[] {
  return [
    { providerId: 'stampmitra', enabled: config.stampMitraEnabled, priority: 10, timeoutMs: 10_000, maxCallsPerMinute: config.stampMitraMaxCallsPerMinute, fallbackOnRateLimit: false, fallbackOnTimeout: false },
    { providerId: 'hyperverge', enabled: config.hyperVergeEnabled, priority: 20, timeoutMs: 12_000, maxCallsPerMinute: config.hyperVergeMaxCallsPerMinute, fallbackOnRateLimit: false, fallbackOnTimeout: false },
    { providerId: 'mock', enabled: config.mockProviderEnabled, priority: 1000, timeoutMs: 1000, maxCallsPerMinute: 0, fallbackOnRateLimit: false, fallbackOnTimeout: false },
  ];
}

export function configuredProviders(config: AppConfig): VehicleDataProvider[] {
  const providers: VehicleDataProvider[] = [
    new StampMitraProvider(config.stampMitraApiKey),
    new HyperVergeProvider(config.hyperVergeAppId, config.hyperVergeAppKey),
  ];
  if (config.nodeEnv !== 'production' && config.mockProviderEnabled) providers.push(new MockVehicleProvider());
  return providers;
}

export async function createApp(dependencies: AppDependencies) {
  const { config } = dependencies;
  const store = dependencies.configStore ?? new MemoryProviderConfigStore(defaultProviderConfigs(config));
  const consentAuditStore = dependencies.consentAuditStore ?? new MemoryConsentAuditStore();
  const runtimeStateStore = dependencies.runtimeStateStore ?? new MemoryProviderRuntimeStateStore();
  const providers = dependencies.providers ?? configuredProviders(config);
  const manager = new ProviderManager(providers, store, config.nodeEnv === 'production', config.authMode === 'oidc', Date.now, runtimeStateStore);
  const authenticateUser = createUserAuthenticator(config);
  const authenticateIdentity = createIdentityAuthenticator(config);
  const authenticateAdmin = createAdminAuthenticator(config);

  const app = Fastify<Server>({
    ajv: { customOptions: { removeAdditional: false } },
    logger: {
      level: config.logLevel,
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers.set-cookie'],
      serializers: {
        req: (request) => ({ method: request.method, url: request.url, hostname: request.hostname, requestId: request.id }),
      },
    },
    genReqId: () => randomUUID(),
    trustProxy: config.trustProxy ? config.trustProxy.split(',').map((address) => address.trim()).filter(Boolean) : false,
  });

  await app.register(cors, { origin: config.corsOrigins.length ? config.corsOrigins : false });
  await app.register(rateLimit, {
    global: true,
    max: config.lookupRateLimitPerMinute,
    timeWindow: 60_000,
    errorResponseBuilder: (_request, context) => Object.assign(
      new Error('Rate limit exceeded.'),
      { statusCode: context.statusCode, code: 'RATE_LIMIT_EXCEEDED' },
    ),
  });
  await app.register(swagger, {
    openapi: {
      info: { title: 'eVehicle API', version: '1.0.0', description: 'Authorized vehicle lookup backend. Provider keys remain server-side.' },
      servers: [{ url: 'http://localhost:8080', description: 'Local development' }],
      components: { securitySchemes: { userBearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, adminBearer: { type: 'http', scheme: 'bearer' } } },
    },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  app.setErrorHandler((error, request, reply) => {
    const known = error instanceof ApiError;
    const statusCandidate = typeof error === 'object' && error !== null && 'statusCode' in error
      ? (error as { statusCode?: unknown }).statusCode
      : undefined;
    const statusCode = known ? error.statusCode : (typeof statusCandidate === 'number' && statusCandidate >= 400 && statusCandidate < 600 ? statusCandidate : 500);
    const code = known ? error.code : statusCode === 429 ? 'RATE_LIMIT_EXCEEDED' : statusCode === 400 ? 'INVALID_REQUEST' : 'INTERNAL_ERROR';
    const message = known ? error.message : statusCode === 429 ? 'Too many requests. Please try again later.' : statusCode === 400 ? 'Request validation failed.' : 'The request could not be completed.';
    request.log.warn({ code, statusCode }, 'API request failed');
    reply.status(statusCode).send({ error: { code, message, requestId: request.id } });
  });

  app.get('/api/v1/health', {
    schema: { tags: ['health'], response: { 200: { type: 'object', properties: { status: { type: 'string' }, liveProviderConfigured: { type: 'boolean' }, liveLookupVerified: { type: 'boolean' } }, required: ['status', 'liveProviderConfigured', 'liveLookupVerified'] } } },
  }, async () => {
    const statuses = await manager.status();
    const usableLive = statuses.filter((item) => item.enabled && item.configured && item.activationAllowed && !item.mockData);
    const liveProviderConfigured = usableLive.length > 0;
    const liveLookupVerified = usableLive.some((item) => item.recordsFound > 0);
    return {
      status: liveLookupVerified ? 'ok' : liveProviderConfigured ? 'unverified' : 'degraded',
      liveProviderConfigured,
      liveLookupVerified,
    };
  });

  app.get('/api/v1/health/live', async () => ({ status: 'ok' }));

  app.post('/api/v1/vehicle/lookup', {
    preHandler: authenticateUser,
    schema: {
      tags: ['vehicle'],
      security: [{ userBearer: [] }],
      body: {
        type: 'object', additionalProperties: false, required: ['registrationNumber', 'consent'],
        properties: {
          registrationNumber: { type: 'string', minLength: 5, maxLength: 16, pattern: '^[A-Za-z0-9 .\\-]+$' },
          consent: {
            type: 'object', additionalProperties: false, required: ['granted', 'noticeVersion', 'relationship'],
            properties: { granted: { const: true }, noticeVersion: { const: 'vehicle-lookup-v1' }, relationship: { const: 'owner_or_authorized' } },
          },
        },
      },
      response: {
        200: {
          type: 'object', required: ['data'], properties: { data: { type: 'object', additionalProperties: true } },
        },
      },
    },
  }, async (request) => {
    const body = request.body as { registrationNumber: string; consent: { granted: true; noticeVersion: string; relationship: string } };
    const registrationNumber = normalizeRegistration(body.registrationNumber);
    if (!isValidRegistration(registrationNumber)) throw new ApiError(400, 'INVALID_REGISTRATION', 'Enter a valid Indian vehicle registration number.');
    if (!request.vehicleUser?.eligible) throw new ApiError(403, 'VEHICLE_LOOKUP_NOT_ALLOWED', 'This account is not eligible for vehicle lookup.');
    if (!body.consent.granted || body.consent.noticeVersion !== 'vehicle-lookup-v1') throw new ApiError(400, 'CONSENT_REQUIRED', 'Accept the vehicle data notice before lookup.');
    const identity = request.vehicleIdentity;
    if (!identity) throw new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Sign in to use vehicle lookup.');
    const userReference = createHmac('sha256', config.consentAuditHmacKey).update(`${identity.issuer}\n${identity.subject}`).digest('hex');
    const consentedAt = new Date();
    try {
      await consentAuditStore.append({
        userReference,
        noticeVersion: body.consent.noticeVersion,
        status: 'granted',
        consentedAt,
        expiresAt: new Date(consentedAt.getTime() + config.consentAuditRetentionDays * 24 * 60 * 60 * 1000),
      });
    } catch {
      throw new ApiError(503, 'CONSENT_AUDIT_UNAVAILABLE', 'Vehicle lookup is temporarily unavailable. Please try again later.');
    }
    const result = await manager.lookup(registrationNumber);
    if (result.kind === 'not_found') throw new ApiError(404, 'VEHICLE_NOT_FOUND', 'No vehicle record was found.');
    return { data: result.vehicle };
  });

  app.post('/api/v1/consent/withdraw', {
    preHandler: authenticateIdentity,
    schema: {
      tags: ['consent'], security: [{ userBearer: [] }],
      body: { type: 'object', additionalProperties: false, required: ['noticeVersion'], properties: { noticeVersion: { const: 'vehicle-lookup-v1' } } },
    },
  }, async (request) => {
    const identity = request.vehicleIdentity;
    if (!identity) throw new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Sign in to manage your consent records.');
    const consentedAt = new Date();
    const userReference = createHmac('sha256', config.consentAuditHmacKey).update(`${identity.issuer}\n${identity.subject}`).digest('hex');
    try {
      await consentAuditStore.append({
        userReference,
        noticeVersion: 'vehicle-lookup-v1',
        status: 'withdrawn',
        consentedAt,
        expiresAt: new Date(consentedAt.getTime() + config.consentAuditRetentionDays * 24 * 60 * 60 * 1000),
      });
    } catch {
      throw new ApiError(503, 'CONSENT_AUDIT_UNAVAILABLE', 'Consent could not be recorded. Please try again later.');
    }
    return { status: 'withdrawn' };
  });

  app.delete('/api/v1/consent-audit/me', {
    preHandler: authenticateIdentity,
    schema: { tags: ['consent'], security: [{ userBearer: [] }] },
  }, async (request) => {
    const identity = request.vehicleIdentity;
    if (!identity) throw new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Sign in to manage your consent records.');
    const userReference = createHmac('sha256', config.consentAuditHmacKey).update(`${identity.issuer}\n${identity.subject}`).digest('hex');
    try {
      await consentAuditStore.deleteForUser(userReference);
    } catch {
      throw new ApiError(503, 'CONSENT_AUDIT_UNAVAILABLE', 'Consent records could not be deleted. Please try again later.');
    }
    return { status: 'deleted' };
  });

  app.get('/api/v1/providers/status', {
    preHandler: authenticateAdmin,
    schema: { tags: ['admin'], security: [{ adminBearer: [] }], response: { 200: { type: 'object', properties: { providers: { type: 'array', items: { type: 'object', additionalProperties: true } } }, required: ['providers'] } } },
  }, async () => ({ providers: await manager.status() }));

  app.post('/api/v1/admin/providers/configure', {
    preHandler: authenticateAdmin,
    schema: {
      tags: ['admin'], security: [{ adminBearer: [] }],
      body: {
        type: 'object', additionalProperties: false, required: ['providers'],
        properties: { providers: { type: 'array', minItems: 3, maxItems: 3, items: {
          type: 'object', additionalProperties: false, required: ['providerId', 'enabled', 'priority', 'timeoutMs', 'maxCallsPerMinute', 'fallbackOnRateLimit', 'fallbackOnTimeout'],
          properties: {
            providerId: { enum: ['stampmitra', 'hyperverge', 'mock'] }, enabled: { type: 'boolean' }, priority: { type: 'integer', minimum: 1, maximum: 1000 },
            timeoutMs: { type: 'integer', minimum: 250, maximum: 30000 }, maxCallsPerMinute: { type: 'integer', minimum: 0, maximum: 10000 }, fallbackOnRateLimit: { type: 'boolean' },
            fallbackOnTimeout: { type: 'boolean' },
          },
        } } },
      },
    },
  }, async (request) => {
    const body = request.body as { providers: ProviderRuntimeConfig[] };
    await manager.configure(body.providers);
    return { providers: await manager.status() };
  });

  app.addHook('onClose', async () => { await dependencies.pool?.end(); });
  return app;
}
