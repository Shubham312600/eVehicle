export type AppConfig = {
  nodeEnv: 'development' | 'test' | 'production';
  host: string;
  port: number;
  trustProxy: string;
  logLevel: string;
  corsOrigins: string[];
  authMode: 'development' | 'oidc';
  jwtIssuer: string;
  jwtAudience: string;
  jwtJwksUrl: string;
  eligibilityClaim: string;
  adminRole: string;
  providerSettingsStore: 'memory' | 'postgres';
  databaseUrl: string;
  consentAuditHmacKey: string;
  consentAuditRetentionDays: number;
  mockProviderEnabled: boolean;
  stampMitraEnabled: boolean;
  stampMitraApiKey: string;
  stampMitraMaxCallsPerMinute: number;
  hyperVergeEnabled: boolean;
  hyperVergeAppId: string;
  hyperVergeAppKey: string;
  hyperVergeMaxCallsPerMinute: number;
  lookupRateLimitPerMinute: number;
};

const bool = (value: string | undefined, fallback: boolean) => value === undefined ? fallback : value.toLowerCase() === 'true';
const number = (value: string | undefined, fallback: number) => {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error('Invalid numeric environment configuration.');
  return parsed;
};

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = (env.NODE_ENV ?? 'development') as AppConfig['nodeEnv'];
  if (!['development', 'test', 'production'].includes(nodeEnv)) throw new Error('NODE_ENV must be development, test, or production.');
  const authMode = (env.AUTH_MODE ?? (nodeEnv === 'production' ? 'oidc' : 'development')) as AppConfig['authMode'];
  const providerSettingsStore = (env.PROVIDER_SETTINGS_STORE ?? (nodeEnv === 'production' ? 'postgres' : 'memory')) as AppConfig['providerSettingsStore'];
  if (!['development', 'oidc'].includes(authMode)) throw new Error('AUTH_MODE must be development or oidc.');
  if (!['memory', 'postgres'].includes(providerSettingsStore)) throw new Error('PROVIDER_SETTINGS_STORE must be memory or postgres.');

  const config: AppConfig = {
    nodeEnv,
    // Bind locally for development, but to the container interface in production.
    host: env.HOST ?? (nodeEnv === 'production' ? '0.0.0.0' : '127.0.0.1'),
    port: number(env.PORT, 8080),
    trustProxy: env.TRUST_PROXY ?? '',
    logLevel: env.LOG_LEVEL ?? 'info',
    corsOrigins: (env.CORS_ORIGINS ?? '').split(',').map((item) => item.trim()).filter(Boolean),
    authMode,
    jwtIssuer: env.JWT_ISSUER ?? '',
    jwtAudience: env.JWT_AUDIENCE ?? '',
    jwtJwksUrl: env.JWT_JWKS_URL ?? '',
    eligibilityClaim: env.ELIGIBILITY_CLAIM ?? 'vehicle_lookup_eligible',
    adminRole: env.ADMIN_ROLE ?? 'evehicle_admin',
    providerSettingsStore,
    databaseUrl: env.DATABASE_URL ?? '',
    consentAuditHmacKey: env.CONSENT_AUDIT_HMAC_KEY ?? (nodeEnv === 'production' ? '' : 'development-only-consent-audit-key-do-not-use-in-production'),
    consentAuditRetentionDays: number(env.CONSENT_AUDIT_RETENTION_DAYS, 365),
    mockProviderEnabled: bool(env.MOCK_PROVIDER_ENABLED, nodeEnv !== 'production'),
    stampMitraEnabled: bool(env.STAMP_MITRA_ENABLED, false),
    stampMitraApiKey: env.STAMP_MITRA_API_KEY ?? '',
    stampMitraMaxCallsPerMinute: number(env.STAMP_MITRA_MAX_CALLS_PER_MINUTE, 50),
    hyperVergeEnabled: bool(env.HYPERVERGE_ENABLED, false),
    hyperVergeAppId: env.HYPERVERGE_APP_ID ?? '',
    hyperVergeAppKey: env.HYPERVERGE_APP_KEY ?? '',
    hyperVergeMaxCallsPerMinute: number(env.HYPERVERGE_MAX_CALLS_PER_MINUTE, 0),
    lookupRateLimitPerMinute: number(env.LOOKUP_RATE_LIMIT_PER_MINUTE, 20),
  };

  if (nodeEnv === 'production') {
    if (config.authMode !== 'oidc' || !config.jwtIssuer || !config.jwtAudience || !config.jwtJwksUrl) {
      throw new Error('Production requires OIDC issuer, audience, and JWKS settings.');
    }
    if (config.providerSettingsStore !== 'postgres' || !config.databaseUrl) {
      throw new Error('Production requires PostgreSQL-backed provider configuration.');
    }
    if (Buffer.byteLength(config.consentAuditHmacKey, 'utf8') < 32) throw new Error('Production requires a consent audit HMAC key of at least 32 bytes.');
    if (config.consentAuditRetentionDays < 30 || config.consentAuditRetentionDays > 3650) throw new Error('Consent audit retention must be between 30 and 3650 days.');
    if (config.mockProviderEnabled) throw new Error('Mock vehicle data cannot be enabled in production.');
    if (config.stampMitraApiKey.trim().startsWith('sk_test_')) throw new Error('StampMitra sandbox credentials cannot be used in production.');
    for (const value of [config.jwtIssuer, config.jwtJwksUrl]) {
      let parsed: URL;
      try { parsed = new URL(value); } catch { throw new Error('Production OIDC URLs must be valid HTTPS URLs.'); }
      if (parsed.protocol !== 'https:') throw new Error('Production OIDC URLs must use HTTPS.');
    }
  }
  if (config.authMode === 'oidc' && (!config.jwtIssuer || !config.jwtAudience || !config.jwtJwksUrl)) {
    throw new Error('OIDC mode requires issuer, audience, and JWKS URL.');
  }
  if (config.providerSettingsStore === 'postgres' && !config.databaseUrl) throw new Error('PostgreSQL mode requires DATABASE_URL.');
  if (config.consentAuditRetentionDays < 1 || config.consentAuditRetentionDays > 3650) throw new Error('Consent audit retention must be between 1 and 3650 days.');
  return config;
}
