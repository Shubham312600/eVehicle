import type { Pool } from 'pg';

export type ConsentStatus = 'granted' | 'withdrawn';

/** Privacy-minimal audit event. Registration numbers and lookup payloads are intentionally absent. */
export type ConsentAuditEvent = {
  userReference: string;
  noticeVersion: string;
  status: ConsentStatus;
  consentedAt: Date;
  expiresAt: Date;
};

export interface ConsentAuditStore {
  append(event: ConsentAuditEvent): Promise<void>;
  deleteForUser(userReference: string): Promise<number>;
  purgeExpired(): Promise<number>;
}

export class MemoryConsentAuditStore implements ConsentAuditStore {
  private readonly events: ConsentAuditEvent[] = [];

  async append(event: ConsentAuditEvent): Promise<void> {
    this.events.push({ ...event, consentedAt: new Date(event.consentedAt), expiresAt: new Date(event.expiresAt) });
  }

  async deleteForUser(userReference: string): Promise<number> {
    const retained = this.events.filter((event) => event.userReference !== userReference);
    const deleted = this.events.length - retained.length;
    this.events.splice(0, this.events.length, ...retained);
    return deleted;
  }

  async purgeExpired(now = new Date()): Promise<number> {
    const retained = this.events.filter((event) => event.expiresAt > now);
    const deleted = this.events.length - retained.length;
    this.events.splice(0, this.events.length, ...retained);
    return deleted;
  }
}

export class PostgresConsentAuditStore implements ConsentAuditStore {
  constructor(private readonly pool: Pool) {}

  async append(event: ConsentAuditEvent): Promise<void> {
    await this.pool.query(
      `INSERT INTO vehicle_consent_audit(user_reference, notice_version, consent_status, consented_at, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [event.userReference, event.noticeVersion, event.status, event.consentedAt, event.expiresAt],
    );
  }

  async deleteForUser(userReference: string): Promise<number> {
    const result = await this.pool.query('DELETE FROM vehicle_consent_audit WHERE user_reference = $1', [userReference]);
    return result.rowCount ?? 0;
  }

  async purgeExpired(): Promise<number> {
    const result = await this.pool.query('DELETE FROM vehicle_consent_audit WHERE expires_at <= NOW()');
    return result.rowCount ?? 0;
  }
}
