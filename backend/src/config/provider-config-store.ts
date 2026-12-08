import type { Pool } from 'pg';
import type { ProviderId } from '../domain/vehicle.js';

export type ProviderRuntimeConfig = {
  providerId: ProviderId;
  enabled: boolean;
  priority: number;
  timeoutMs: number;
  maxCallsPerMinute: number;
  fallbackOnRateLimit: boolean;
  fallbackOnTimeout: boolean;
};

export interface ProviderConfigStore {
  list(): Promise<ProviderRuntimeConfig[]>;
  save(items: ProviderRuntimeConfig[]): Promise<void>;
}

export class MemoryProviderConfigStore implements ProviderConfigStore {
  private values: ProviderRuntimeConfig[];
  constructor(initial: ProviderRuntimeConfig[]) { this.values = initial.map((item) => ({ ...item })); }
  async list() { return this.values.map((item) => ({ ...item })); }
  async save(items: ProviderRuntimeConfig[]) { this.values = items.map((item) => ({ ...item })); }
}

type ProviderRow = {
  provider_id: ProviderId;
  enabled: boolean;
  priority: number;
  timeout_ms: number;
  max_calls_per_minute: number;
  fallback_on_rate_limit: boolean;
  fallback_on_timeout: boolean;
};

export class PostgresProviderConfigStore implements ProviderConfigStore {
  constructor(private readonly pool: Pool) {}

  async list(): Promise<ProviderRuntimeConfig[]> {
    const result = await this.pool.query<ProviderRow>(
      'SELECT provider_id, enabled, priority, timeout_ms, max_calls_per_minute, fallback_on_rate_limit, fallback_on_timeout FROM vehicle_provider_settings ORDER BY priority ASC',
    );
    return result.rows.map((row) => ({
      providerId: row.provider_id,
      enabled: row.enabled,
      priority: row.priority,
      timeoutMs: row.timeout_ms,
      maxCallsPerMinute: row.max_calls_per_minute,
      fallbackOnRateLimit: row.fallback_on_rate_limit,
      fallbackOnTimeout: row.fallback_on_timeout,
    }));
  }

  async save(items: ProviderRuntimeConfig[]): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of items) {
        await client.query(
          `INSERT INTO vehicle_provider_settings(provider_id, enabled, priority, timeout_ms, max_calls_per_minute, fallback_on_rate_limit, fallback_on_timeout, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
           ON CONFLICT (provider_id) DO UPDATE SET enabled = EXCLUDED.enabled, priority = EXCLUDED.priority,
             timeout_ms = EXCLUDED.timeout_ms, max_calls_per_minute = EXCLUDED.max_calls_per_minute,
             fallback_on_rate_limit = EXCLUDED.fallback_on_rate_limit, fallback_on_timeout = EXCLUDED.fallback_on_timeout, updated_at = NOW()`,
          [item.providerId, item.enabled, item.priority, item.timeoutMs, item.maxCallsPerMinute, item.fallbackOnRateLimit, item.fallbackOnTimeout],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
