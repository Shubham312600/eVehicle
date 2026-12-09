import type { Pool } from 'pg';
import type { ProviderId } from '../domain/vehicle.js';

export type ProviderCircuit = 'closed' | 'open' | 'half_open';

export type ProviderRuntimeState = {
  circuit: ProviderCircuit;
  consecutiveFailures: number;
  successes: number;
  recordsFound: number;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  openUntilMs: number;
  probeLeaseUntilMs: number;
};

export interface ProviderRuntimeStateStore {
  acquirePermit(providerId: ProviderId, nowMs: number, probeLeaseMs: number): Promise<boolean>;
  releasePermit(providerId: ProviderId): Promise<void>;
  consumeRateSlot(providerId: ProviderId, limit: number, nowMs: number): Promise<boolean>;
  recordResponse(providerId: ProviderId, found: boolean, nowMs: number): Promise<void>;
  recordFailure(providerId: ProviderId, threshold: number, openMs: number, nowMs: number): Promise<void>;
  getState(providerId: ProviderId, nowMs: number): Promise<ProviderRuntimeState>;
}

function emptyState(): ProviderRuntimeState {
  return { circuit: 'closed', consecutiveFailures: 0, successes: 0, recordsFound: 0, lastSuccessAt: null, lastFailureAt: null, openUntilMs: 0, probeLeaseUntilMs: 0 };
}

export class MemoryProviderRuntimeStateStore implements ProviderRuntimeStateStore {
  private readonly states = new Map<ProviderId, ProviderRuntimeState>();
  private readonly windows = new Map<string, number>();

  async acquirePermit(providerId: ProviderId, nowMs: number, probeLeaseMs: number): Promise<boolean> {
    const state = this.state(providerId);
    if (state.circuit === 'closed') return true;
    if (state.circuit === 'open' && state.openUntilMs > nowMs) return false;
    if (state.circuit === 'half_open' && state.probeLeaseUntilMs > nowMs) return false;
    state.circuit = 'half_open';
    state.probeLeaseUntilMs = nowMs + probeLeaseMs;
    return true;
  }

  async releasePermit(providerId: ProviderId): Promise<void> {
    const state = this.state(providerId);
    if (state.circuit === 'half_open') {
      state.circuit = 'open';
      state.probeLeaseUntilMs = 0;
    }
  }

  async consumeRateSlot(providerId: ProviderId, limit: number, nowMs: number): Promise<boolean> {
    if (limit <= 0) return true;
    const windowStart = Math.floor(nowMs / 60_000) * 60_000;
    const key = `${providerId}:${windowStart}`;
    const count = this.windows.get(key) ?? 0;
    if (count >= limit) return false;
    this.windows.set(key, count + 1);
    return true;
  }

  async recordResponse(providerId: ProviderId, found: boolean, nowMs: number): Promise<void> {
    const state = this.state(providerId);
    state.circuit = 'closed';
    state.consecutiveFailures = 0;
    state.openUntilMs = 0;
    state.probeLeaseUntilMs = 0;
    state.successes += 1;
    if (found) state.recordsFound += 1;
    state.lastSuccessAt = new Date(nowMs).toISOString();
  }

  async recordFailure(providerId: ProviderId, threshold: number, openMs: number, nowMs: number): Promise<void> {
    const state = this.state(providerId);
    state.consecutiveFailures += 1;
    state.lastFailureAt = new Date(nowMs).toISOString();
    if (state.circuit !== 'closed' || state.consecutiveFailures >= threshold) {
      state.circuit = 'open';
      state.openUntilMs = nowMs + openMs;
    }
    state.probeLeaseUntilMs = 0;
  }

  async getState(providerId: ProviderId, nowMs: number): Promise<ProviderRuntimeState> {
    const state = { ...this.state(providerId) };
    if (state.circuit === 'open' && state.openUntilMs <= nowMs) state.circuit = 'half_open';
    return state;
  }

  private state(providerId: ProviderId): ProviderRuntimeState {
    let state = this.states.get(providerId);
    if (!state) {
      state = emptyState();
      this.states.set(providerId, state);
    }
    return state;
  }
}

type RuntimeRow = {
  circuit_state: ProviderCircuit;
  consecutive_failures: number;
  successes: number;
  records_found: number;
  last_success_at: Date | null;
  last_failure_at: Date | null;
  open_until: Date | null;
  probe_lease_until: Date | null;
};

export class PostgresProviderRuntimeStateStore implements ProviderRuntimeStateStore {
  constructor(private readonly pool: Pool) {}

  async acquirePermit(providerId: ProviderId, nowMs: number, probeLeaseMs: number): Promise<boolean> {
    await this.ensureRow(providerId);
    const now = new Date(nowMs);
    const leaseUntil = new Date(nowMs + probeLeaseMs);
    const result = await this.pool.query(
      `UPDATE vehicle_provider_runtime_state
       SET circuit_state = CASE WHEN circuit_state = 'closed' THEN 'closed' ELSE 'half_open' END,
           probe_lease_until = CASE WHEN circuit_state = 'closed' THEN NULL ELSE $3 END,
           updated_at = $2
       WHERE provider_id = $1 AND (
         circuit_state = 'closed'
         OR (circuit_state = 'open' AND open_until <= $2)
         OR (circuit_state = 'half_open' AND (probe_lease_until IS NULL OR probe_lease_until <= $2))
       )
       RETURNING provider_id`,
      [providerId, now, leaseUntil],
    );
    return result.rowCount === 1;
  }

  async releasePermit(providerId: ProviderId): Promise<void> {
    await this.pool.query(
      `UPDATE vehicle_provider_runtime_state SET circuit_state = 'open', probe_lease_until = NULL, updated_at = NOW()
       WHERE provider_id = $1 AND circuit_state = 'half_open'`,
      [providerId],
    );
  }

  async consumeRateSlot(providerId: ProviderId, limit: number, nowMs: number): Promise<boolean> {
    if (limit <= 0) return true;
    const windowStartMs = Math.floor(nowMs / 60_000) * 60_000;
    const result = await this.pool.query(
      `INSERT INTO vehicle_provider_rate_windows(provider_id, window_start, call_count, updated_at)
       VALUES ($1, $2, 1, NOW())
       ON CONFLICT (provider_id, window_start) DO UPDATE
         SET call_count = vehicle_provider_rate_windows.call_count + 1, updated_at = NOW()
         WHERE vehicle_provider_rate_windows.call_count < $3
       RETURNING call_count`,
      [providerId, new Date(windowStartMs), limit],
    );
    return result.rowCount === 1;
  }

  async recordResponse(providerId: ProviderId, found: boolean, nowMs: number): Promise<void> {
    await this.ensureRow(providerId);
    await this.pool.query(
      `UPDATE vehicle_provider_runtime_state
       SET consecutive_failures = 0, circuit_state = 'closed', open_until = NULL, probe_lease_until = NULL,
           successes = successes + 1, records_found = records_found + $2, last_success_at = $3, updated_at = $3
       WHERE provider_id = $1`,
      [providerId, found ? 1 : 0, new Date(nowMs)],
    );
  }

  async recordFailure(providerId: ProviderId, threshold: number, openMs: number, nowMs: number): Promise<void> {
    await this.ensureRow(providerId);
    await this.pool.query(
      `UPDATE vehicle_provider_runtime_state
       SET consecutive_failures = consecutive_failures + 1,
           circuit_state = CASE WHEN circuit_state IN ('open', 'half_open') OR consecutive_failures + 1 >= $2 THEN 'open' ELSE 'closed' END,
           open_until = CASE WHEN circuit_state IN ('open', 'half_open') OR consecutive_failures + 1 >= $2 THEN $3 ELSE open_until END,
           probe_lease_until = NULL, last_failure_at = $4, updated_at = $4
       WHERE provider_id = $1`,
      [providerId, threshold, new Date(nowMs + openMs), new Date(nowMs)],
    );
  }

  async getState(providerId: ProviderId, nowMs: number): Promise<ProviderRuntimeState> {
    const result = await this.pool.query<RuntimeRow>(
      `SELECT circuit_state, consecutive_failures, successes, records_found, last_success_at, last_failure_at, open_until, probe_lease_until
       FROM vehicle_provider_runtime_state WHERE provider_id = $1`,
      [providerId],
    );
    const row = result.rows[0];
    if (!row) return emptyState();
    const openUntilMs = row.open_until?.getTime() ?? 0;
    const probeLeaseUntilMs = row.probe_lease_until?.getTime() ?? 0;
    return {
      circuit: row.circuit_state === 'open' && openUntilMs <= nowMs ? 'half_open' : row.circuit_state,
      consecutiveFailures: row.consecutive_failures,
      successes: row.successes,
      recordsFound: row.records_found,
      lastSuccessAt: row.last_success_at?.toISOString() ?? null,
      lastFailureAt: row.last_failure_at?.toISOString() ?? null,
      openUntilMs,
      probeLeaseUntilMs,
    };
  }

  private async ensureRow(providerId: ProviderId): Promise<void> {
    await this.pool.query('INSERT INTO vehicle_provider_runtime_state(provider_id) VALUES ($1) ON CONFLICT (provider_id) DO NOTHING', [providerId]);
  }
}
