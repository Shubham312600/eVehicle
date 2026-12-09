import { Pool } from 'pg';
import { readConfig } from './config.js';
import { MemoryProviderConfigStore, PostgresProviderConfigStore } from './config/provider-config-store.js';
import { MemoryConsentAuditStore, PostgresConsentAuditStore } from './audit/consent-audit-store.js';
import { defaultProviderConfigs, createApp } from './app.js';
import { MemoryProviderRuntimeStateStore, PostgresProviderRuntimeStateStore } from './providers/runtime-state-store.js';

const config = readConfig();
const pool = config.providerSettingsStore === 'postgres'
  ? new Pool({ connectionString: config.databaseUrl, ssl: config.nodeEnv === 'production' ? { rejectUnauthorized: true } : undefined, max: 10 })
  : undefined;
const store = pool
  ? new PostgresProviderConfigStore(pool)
  : new MemoryProviderConfigStore(defaultProviderConfigs(config));
const consentAuditStore = pool ? new PostgresConsentAuditStore(pool) : new MemoryConsentAuditStore();
const runtimeStateStore = pool ? new PostgresProviderRuntimeStateStore(pool) : new MemoryProviderRuntimeStateStore();

const app = await createApp({ config, configStore: store, consentAuditStore, runtimeStateStore, pool });
try {
  await app.listen({ host: config.host, port: config.port });
} catch {
  app.log.error({ code: 'STARTUP_FAILED' }, 'API server did not start');
  await app.close();
  process.exitCode = 1;
}
